#include "../platform.h"

#include <QFile>
#include <QProcess>
#include <QSocketNotifier>
#include <QWidget>

// Xlib defines short macros that clash with Qt, so it comes last.
#include <X11/XKBlib.h>
#include <X11/Xlib.h>
#include <X11/keysym.h>

namespace {

constexpr int kActions = 3;
constexpr KeySym kKeys[kActions] = {XK_s, XK_c, XK_q};
constexpr const char* kLetters[kActions] = {"S", "C", "Q"};

bool grabFailed = false;

constexpr char kInstall[] =
    "printf '%s' \"$1\" > /etc/udev/rules.d/70-steadyhand.rules && "
    "mkdir -p /etc/modules-load.d && echo uinput > /etc/modules-load.d/steadyhand.conf && "
    "{ modprobe uinput || true; } && udevadm control --reload && "
    "udevadm trigger --action=change --subsystem-match=input --subsystem-match=misc && udevadm settle";

}  // namespace

void platform::requestAccess(QWidget*) {
    // Lets the person at this computer use its mice and create a virtual one.
    QFile rule(":/70-steadyhand.rules");
    if (rule.open(QIODevice::ReadOnly)) QProcess::startDetached("pkexec", {"/bin/sh", "-c", kInstall, "sh", rule.readAll()});
}

std::string platform::accessHint() { return "Linux will ask for your password, once."; }

bool platform::cursorPositionKnown() { return qEnvironmentVariableIsEmpty("WAYLAND_DISPLAY"); }

void platform::keepOnTop(QWidget*) {}

struct platform::Shortcuts::State {
    std::function<void(Action)> onAction;
    Display* display = nullptr;
    std::unique_ptr<QSocketNotifier> notifier;
    std::string names[kActions];
    KeyCode codes[kActions]{};
    bool down[kActions]{};

    /** Takes Ctrl+Alt+key, or Ctrl+Alt+Shift+key if another program owns the first. */
    void take(int action) {
        codes[action] = XKeysymToKeycode(display, kKeys[action]);
        for (const unsigned shift : {0u, unsigned(ShiftMask)}) {
            const unsigned modifiers = ControlMask | Mod1Mask | shift;
            grabFailed = false;
            // Caps Lock and Num Lock count as modifiers, so ask for every combination.
            for (const unsigned locks : {0u, unsigned(LockMask), unsigned(Mod2Mask), unsigned(LockMask | Mod2Mask)})
                XGrabKey(display, codes[action], modifiers | locks, DefaultRootWindow(display), True, GrabModeAsync, GrabModeAsync);
            XSync(display, False);
            if (!grabFailed) {
                names[action] = std::string(shift ? "Ctrl+Alt+Shift+" : "Ctrl+Alt+") + kLetters[action];
                return;
            }
        }
    }

    void read() {
        while (XPending(display)) {
            XEvent e;
            XNextEvent(display, &e);
            if (e.type != KeyPress && e.type != KeyRelease) continue;
            for (int a = 0; a < kActions; a++) {
                if (e.xkey.keycode != codes[a]) continue;
                const bool first = e.type == KeyPress && !down[a];  // not a repeat
                down[a] = e.type == KeyPress;
                if (first) onAction(Action(a));
            }
        }
    }
};

platform::Shortcuts::Shortcuts(std::function<void(Action)> onAction) : state_(std::make_unique<State>()) {
    state_->onAction = std::move(onAction);
    // Wayland lets no program watch the keyboard. There, people set shortcuts in their desktop's settings.
    if (!cursorPositionKnown()) return;
    state_->display = XOpenDisplay(nullptr);
    if (!state_->display) return;
    XkbSetDetectableAutoRepeat(state_->display, True, nullptr);
    const auto previous = XSetErrorHandler([](Display*, XErrorEvent*) {
        grabFailed = true;
        return 0;
    });
    for (int a = 0; a < kActions; a++) state_->take(a);
    XSetErrorHandler(previous);
    state_->notifier = std::make_unique<QSocketNotifier>(ConnectionNumber(state_->display), QSocketNotifier::Read);
    QObject::connect(state_->notifier.get(), &QSocketNotifier::activated, [s = state_.get()] { s->read(); });
}

platform::Shortcuts::~Shortcuts() {
    state_->notifier.reset();
    if (state_->display) XCloseDisplay(state_->display);
}

std::string platform::Shortcuts::name(Action action) const { return state_->names[action]; }
