#include "../pointer_service.h"

#include <fcntl.h>
#include <linux/uinput.h>
#include <poll.h>
#include <sys/eventfd.h>
#include <sys/inotify.h>
#include <sys/ioctl.h>
#include <sys/timerfd.h>
#include <unistd.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <bitset>
#include <cerrno>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <map>
#include <string>
#include <thread>
#include <utility>
#include <vector>

using steady::Point;

namespace {

constexpr char kDeviceName[] = "SteadyHand pointer";
constexpr double kPublishEveryS = 1 / 30.0;
/** How soon to try again to take a mouse whose button is down. */
constexpr double kRetryS = 0.1;

using KeySet = std::bitset<KEY_CNT>;

double now() {
    return std::chrono::duration<double>(std::chrono::steady_clock::now().time_since_epoch()).count();
}

/** A file descriptor that closes itself. */
class Fd {
public:
    Fd() = default;
    explicit Fd(int fd) : fd_(fd) {}
    Fd(Fd&& other) noexcept : fd_(std::exchange(other.fd_, -1)) {}
    Fd& operator=(Fd&& other) noexcept {
        std::swap(fd_, other.fd_);
        return *this;
    }
    ~Fd() {
        if (fd_ >= 0) close(fd_);
    }
    operator int() const { return fd_; }

private:
    int fd_ = -1;
};

/** Reads one of the kernel's capability lists: hexadecimal words, highest first. */
KeySet readBits(const std::filesystem::path& path) {
    std::ifstream in(path);
    std::vector<unsigned long> words;
    for (std::string word; in >> word;) words.push_back(std::stoul(word, nullptr, 16));
    KeySet bits;
    constexpr size_t kBits = 8 * sizeof(unsigned long);
    for (size_t w = 0; w < words.size(); w++)
        for (size_t b = 0; b < kBits; b++)
            if ((words[words.size() - 1 - w] >> b & 1) && w * kBits + b < bits.size()) bits.set(w * kBits + b);
    return bits;
}

struct MouseInfo {
    std::string path;
    KeySet keys;
};

/** Every mouse, trackball and pointing stick, whether or not we may open it. */
std::vector<MouseInfo> findMice() {
    std::vector<MouseInfo> mice;
    std::error_code error;
    for (const auto& entry : std::filesystem::directory_iterator("/sys/class/input", error)) {
        const std::string node = entry.path().filename();
        if (node.rfind("event", 0) != 0) continue;
        const auto device = entry.path() / "device";
        std::string name;
        std::getline(std::ifstream(device / "name") >> std::ws, name);
        const KeySet axes = readBits(device / "capabilities/rel"), keys = readBits(device / "capabilities/key");
        if (name != kDeviceName && axes[REL_X] && axes[REL_Y] && keys[BTN_LEFT]) mice.push_back({"/dev/input/" + node, keys});
    }
    return mice;
}

KeySet keysDown(int fd) {
    std::array<unsigned char, KEY_CNT / 8 + 1> raw{};
    ioctl(fd, EVIOCGKEY(raw.size()), raw.data());
    KeySet down;
    for (size_t k = 0; k < down.size(); k++) down[k] = raw[k / 8] >> (k % 8) & 1;
    return down;
}

/** The mouse that the desktop sees in place of the real ones. */
class VirtualMouse {
public:
    /** Has at least these buttons and keys. Returns false if the system does not allow it. */
    bool ensure(const KeySet& keys) {
        if (fd_ >= 0 && (keys & ~keys_).none()) return true;
        Fd fd(open("/dev/uinput", O_WRONLY | O_NONBLOCK | O_CLOEXEC));
        if (fd < 0) return false;
        KeySet all = keys_ | keys;
        for (int b = BTN_LEFT; b <= BTN_TASK; b++) all.set(size_t(b));
        ioctl(fd, UI_SET_EVBIT, EV_KEY);
        ioctl(fd, UI_SET_EVBIT, EV_REL);
        for (int axis : {REL_X, REL_Y, REL_WHEEL, REL_HWHEEL, REL_WHEEL_HI_RES, REL_HWHEEL_HI_RES}) ioctl(fd, UI_SET_RELBIT, axis);
        for (size_t k = 0; k < all.size(); k++)
            if (all[k]) ioctl(fd, UI_SET_KEYBIT, int(k));
        uinput_setup setup{};
        setup.id.bustype = BUS_VIRTUAL;
        std::strncpy(setup.name, kDeviceName, sizeof setup.name - 1);
        if (ioctl(fd, UI_DEV_SETUP, &setup) < 0 || ioctl(fd, UI_DEV_CREATE) < 0) return false;
        fd_ = std::move(fd);  // closing the old one removes it
        keys_ = all;
        return true;
    }

    void send(int type, int code, int value) {
        input_event events[2]{};
        events[0].type = __u16(type);
        events[0].code = __u16(code);
        events[0].value = value;
        events[1].type = EV_SYN;
        write(events, sizeof events);
    }

    void move(int dx, int dy) {
        input_event events[3]{};
        events[0].type = events[1].type = EV_REL;
        events[0].code = REL_X;
        events[0].value = dx;
        events[1].code = REL_Y;
        events[1].value = dy;
        events[2].type = EV_SYN;
        write(events, sizeof events);
    }

private:
    void write(const void* data, size_t size) {
        if (::write(fd_, data, size) < 0) std::perror("steadyhand: virtual mouse");
    }

    Fd fd_;
    KeySet keys_;
};

/** A real mouse, taken away from the desktop while it is steadied. */
struct Mouse {
    Fd fd;
    bool taken = false;
    /** Movement since the last complete report. */
    int dx = 0, dy = 0;
    /** Buttons that we have told the desktop are down. */
    KeySet down;
    /** The kernel lost events: ignore the rest until the next complete report. */
    bool dropped = false;
};

}  // namespace

/**
 * Takes each mouse from the desktop (EVIOCGRAB) and plays the steadied movement through a
 * virtual mouse (uinput). This is below the desktop, so it works the same in X11 and Wayland.
 *
 * The price is that nobody tells us where the cursor is. Session works in mouse steps instead,
 * on an endless screen, and the desktop applies its own pointer speed and edges afterwards.
 */
class PointerService::Worker {
public:
    Worker() {
        inotify_add_watch(watch_, "/dev/input", IN_CREATE | IN_ATTRIB | IN_DELETE);
        inotify_add_watch(watch_, "/dev", IN_CREATE | IN_ATTRIB);  // for /dev/uinput
        thread_ = std::thread([this] { run(); });
    }

    ~Worker() {
        quit_ = true;
        signal();
        thread_.join();
    }

    void apply(const PointerSettings& settings) {
        {
            std::lock_guard lock(mutex_);
            requested_ = settings;
        }
        signal();
    }

    PointerStatus status() {
        std::lock_guard lock(mutex_);
        return status_;
    }

private:
    void signal() {
        const uint64_t one = 1;
        if (write(wakeUp_, &one, sizeof one) < 0) std::perror("steadyhand: wake");
    }

    static void drain(int fd) {
        char buffer[4096];
        while (read(fd, buffer, sizeof buffer) > 0) {}
    }

    void run() {
        findDevices();
        while (!quit_) {
            std::vector<pollfd> polled{{wakeUp_, POLLIN, 0}, {watch_, POLLIN, 0}, {timer_, POLLIN, 0}};
            std::vector<std::string> paths;
            for (const auto& [path, mouse] : mice_) {
                if (!mouse.taken) continue;
                polled.push_back({mouse.fd, POLLIN, 0});
                paths.push_back(path);
            }
            schedule();
            if (poll(polled.data(), polled.size(), -1) < 0) continue;

            if (polled[2].revents) drain(timer_);
            for (size_t i = 0; i < paths.size(); i++)
                if (polled[i + 3].revents) readMouse(paths[i]);
            if (polled[1].revents) {
                drain(watch_);
                findDevices();
            }
            if (polled[0].revents) {
                drain(wakeUp_);
                configure();
            }
            if (waiting_) takeMice();
            tick();
            if (now() - publishedAt_ >= kPublishEveryS) publish();
        }
        for (auto& [path, mouse] : mice_) giveBack(mouse);
    }

    void configure() {
        {
            std::lock_guard lock(mutex_);
            settings_ = requested_;
        }
        session_.configure(settings_, sent_, now());
        takeMice();
        publish();
    }

    void findDevices() {
        const std::vector<MouseInfo> found = findMice();
        std::erase_if(mice_, [&](const auto& m) {
            const bool gone = std::none_of(found.begin(), found.end(), [&](const MouseInfo& f) { return f.path == m.first; });
            if (gone) letGoOfButtons(m.second.down);
            return gone;
        });

        KeySet keys;
        bool refused = false;
        for (const MouseInfo& info : found) {
            keys |= info.keys;
            if (mice_.count(info.path)) continue;
            Fd fd(open(info.path.c_str(), O_RDONLY | O_NONBLOCK | O_CLOEXEC));
            if (fd >= 0) mice_[info.path].fd = std::move(fd);
            else refused |= errno == EACCES || errno == EPERM;
        }
        const bool canSend = virtual_.ensure(keys);
        state_ = !canSend || refused ? PointerStatus::State::NeedsAccess
                 : mice_.empty()     ? PointerStatus::State::NoMouse
                                     : PointerStatus::State::Ready;
        ready_ = canSend;
        takeMice();
        publish();
    }

    /** Takes or returns the mice to match the settings. */
    void takeMice() {
        waiting_ = false;
        for (auto& [path, mouse] : mice_) {
            if (!settings_.active() || !ready_) {
                giveBack(mouse);
            } else if (!mouse.taken) {
                // The desktop would never hear the release of a button that is down now.
                if (keysDown(mouse.fd).any()) {
                    waiting_ = true;
                    continue;
                }
                drain(mouse.fd);
                mouse.taken = ioctl(mouse.fd, EVIOCGRAB, 1) == 0;
                mouse.dx = mouse.dy = 0;
            }
        }
    }

    void giveBack(Mouse& mouse) {
        if (!mouse.taken) return;
        letGoOfButtons(mouse.down);
        mouse.down.reset();
        ioctl(mouse.fd, EVIOCGRAB, 0);
        mouse.taken = false;
    }

    void letGoOfButtons(const KeySet& down) {
        for (size_t k = 0; k < down.size(); k++)
            if (down[k]) sendKey(int(k), 0);
    }

    static bool isClickButton(int code) { return code == BTN_LEFT || code == BTN_RIGHT || code == BTN_MIDDLE; }

    void sendKey(int code, int value) {
        if (isClickButton(code)) value ? session_.press(now()) : session_.release();
        virtual_.send(EV_KEY, code, value);
    }

    void readMouse(const std::string& path) {
        Mouse& mouse = mice_[path];
        input_event events[64];
        ssize_t size;
        while ((size = read(mouse.fd, events, sizeof events)) > 0)
            for (size_t i = 0; i < size_t(size) / sizeof *events; i++) handle(mouse, events[i]);
        if (size < 0 && errno == ENODEV) {  // unplugged
            letGoOfButtons(mouse.down);
            mice_.erase(path);
        }
    }

    void handle(Mouse& mouse, const input_event& e) {
        if (e.type == EV_SYN && e.code == SYN_DROPPED) {
            mouse.dropped = true;
        } else if (e.type == EV_SYN && e.code == SYN_REPORT) {
            if (mouse.dropped) {
                mouse.dropped = false;
                setKeys(mouse, keysDown(mouse.fd));
            } else if (mouse.dx || mouse.dy) {
                session_.move(mouse.dx, mouse.dy, now());
            }
            mouse.dx = mouse.dy = 0;
        } else if (mouse.dropped) {
            return;
        } else if (e.type == EV_REL && e.code == REL_X) {
            mouse.dx += e.value;
        } else if (e.type == EV_REL && e.code == REL_Y) {
            mouse.dy += e.value;
        } else if (e.type == EV_REL) {
            session_.scroll();
            virtual_.send(EV_REL, e.code, e.value);
        } else if (e.type == EV_KEY && e.value != 2 && e.code < KEY_CNT && mouse.down[e.code] != (e.value == 1)) {
            mouse.down[e.code] = e.value == 1;
            sendKey(e.code, e.value);
        }
    }

    /** Catches up with buttons after the kernel lost events. */
    void setKeys(Mouse& mouse, const KeySet& down) {
        const KeySet changed = mouse.down ^ down;
        mouse.down = down;
        for (size_t k = 0; k < changed.size(); k++)
            if (changed[k]) sendKey(int(k), down[k]);
    }

    void tick() {
        const auto step = session_.advance(now());
        if (!step) return;
        const int dx = int(std::lround(step->cursor.x - sent_.x)), dy = int(std::lround(step->cursor.y - sent_.y));
        if (dx || dy) virtual_.move(dx, dy);
        sent_ = step->cursor;
        if (step->click) {
            virtual_.send(EV_KEY, BTN_LEFT, 1);
            virtual_.send(EV_KEY, BTN_LEFT, 0);
        }
    }

    void schedule() {
        std::optional<double> due = session_.nextDue();
        if (waiting_) due = std::min(due.value_or(1e18), now() + kRetryS);
        itimerspec spec{};  // zero stops the timer
        if (due) {
            const double t = std::max(*due, 1e-3);
            spec.it_value.tv_sec = time_t(t);
            spec.it_value.tv_nsec = long((t - std::floor(t)) * 1e9);
        }
        timerfd_settime(timer_, TFD_TIMER_ABSTIME, &spec, nullptr);
    }

    void publish() {
        publishedAt_ = now();
        std::lock_guard lock(mutex_);
        static_cast<SessionStatus&>(status_) = session_.status();
        status_.state = state_;
    }

    // Shared with the window's thread, guarded by mutex_.
    std::mutex mutex_;
    PointerSettings requested_;
    PointerStatus status_;
    std::atomic<bool> quit_ = false;

    // Used only on the pointer thread.
    PointerSettings settings_;
    PointerStatus::State state_ = PointerStatus::State::Ready;
    Session session_{[](Point) { return steady::Rect{-1e9, -1e9, 1e9, 1e9}; }};
    VirtualMouse virtual_;
    std::map<std::string, Mouse> mice_;
    bool ready_ = false;
    /** A mouse could not be taken yet because one of its buttons is down. */
    bool waiting_ = false;
    /** All movement sent so far. */
    Point sent_;
    double publishedAt_ = 0;

    Fd wakeUp_{eventfd(0, EFD_NONBLOCK | EFD_CLOEXEC)};
    Fd watch_{inotify_init1(IN_NONBLOCK | IN_CLOEXEC)};
    Fd timer_{timerfd_create(CLOCK_MONOTONIC, TFD_NONBLOCK | TFD_CLOEXEC)};
    std::thread thread_;
};

PointerService::PointerService() : worker_(std::make_unique<Worker>()) {}
PointerService::~PointerService() = default;
void PointerService::apply(const PointerSettings& settings) { worker_->apply(settings); }
PointerStatus PointerService::status() { return worker_->status(); }
