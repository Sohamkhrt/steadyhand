#pragma once
#include <windows.h>

#include <mutex>
#include <optional>
#include <thread>
#include <vector>

#include "../core/dwell.h"
#include "../core/steady_pointer.h"

struct PointerSettings {
    bool steadying = false;
    int steadiness = steady::kDefaultSteadiness;
    /** Index into kTremorPresets. */
    int practice = 0;
    /** Rest the steadied pointer this long to click, tenths of a second. 0 is off. */
    int autoClick = 0;

    bool active() const { return steadying || practice != 0; }
};

/** What the window shows. */
struct PointerStatus {
    /** False if Windows refused the mouse hook. */
    bool hooked = true;
    bool touched = false;
    std::optional<steady::TremorReading> reading;
    std::vector<steady::TrailPoint> trail;
    /** Progress towards an auto-click, 0 to 1, and where it will happen. */
    double dwell = 0;
    POINT cursor{};
};

/**
 * Steadies the system cursor on its own thread, so a busy window never delays the mouse.
 *
 * A low-level mouse hook sees each movement before the cursor moves and cancels it. The
 * filter runs at 120 Hz and SetCursorPos puts the real cursor on the steadied path, so
 * clicks, hover and scrolling are ordinary Windows input in every program. If this process
 * ends for any reason, Windows drops the hook and the mouse works as usual.
 */
class PointerService {
public:
    PointerService();
    ~PointerService();
    PointerService(const PointerService&) = delete;
    PointerService& operator=(const PointerService&) = delete;

    void apply(const PointerSettings& settings);
    PointerStatus status();

private:
    static LRESULT CALLBACK hookProc(int code, WPARAM message, LPARAM data);

    void run();
    void configure();
    void setHook(bool on);
    bool onMouse(WPARAM message, const MSLLHOOKSTRUCT& info);
    void tick();
    void wake();
    void schedule();
    void adoptCursor();
    void autoClick(double seconds);
    steady::Point cursor() const { return {double(placed_.x), double(placed_.y)}; }
    void publish();

    // Shared with the window's thread, guarded by mutex_.
    std::mutex mutex_;
    PointerSettings requested_;
    PointerStatus status_;

    // Used only on the pointer thread.
    PointerSettings settings_;
    steady::SteadyPointer pointer_;
    steady::DwellClicker dwell_;
    HHOOK hook_ = nullptr;
    HANDLE timer_ = nullptr;
    /** Where the cursor was left. Anything else means another program moved it. */
    POINT placed_{};
    bool idle_ = true;
    ULONGLONG lastMoveAt_ = 0, pressedAt_ = 0, hookedAt_ = 0;
    int unexplainedMoves_ = 0;
    int ticksSincePublish_ = 0;
    LONGLONG frequency_ = 0, lastSample_ = 0;

    HANDLE settingsChanged_ = nullptr, quit_ = nullptr;
    std::thread thread_;
};
