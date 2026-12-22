#include "pointer_service.h"

#include <algorithm>
#include <cmath>

using steady::Point;
using steady::Rect;

namespace {

/** With no movement for this long the filter has settled and the clock can slow down, ms. */
constexpr ULONGLONG kIdleAfterMs = 3000;
constexpr LONG kIdlePollMs = 200;
/** After a stall longer than this many samples, skip ahead instead of replaying it. */
constexpr LONGLONG kMaxCatchUp = 30;
/** Cursor moves the hook never saw, in a row, before the hook is presumed lost. */
constexpr int kHookLostAfter = 10;

PointerService* service = nullptr;  // hooks carry no context pointer

LONGLONG now() {
    LARGE_INTEGER t;
    QueryPerformanceCounter(&t);
    return t.QuadPart;
}

Rect displayAt(Point p) {
    const POINT at{std::lround(p.x), std::lround(p.y)};
    MONITORINFO info{};
    info.cbSize = sizeof info;
    GetMonitorInfoW(MonitorFromPoint(at, MONITOR_DEFAULTTONEAREST), &info);
    const RECT& r = info.rcMonitor;
    return {double(r.left), double(r.top), double(r.right), double(r.bottom)};
}

/** Games and full-screen 3D apps hide the cursor and read the mouse directly. Leave them alone. */
bool cursorHidden() {
    CURSORINFO info{};
    info.cbSize = sizeof info;
    return GetCursorInfo(&info) && info.flags != CURSOR_SHOWING;
}

bool anyButtonDown() {
    return (GetAsyncKeyState(VK_LBUTTON) | GetAsyncKeyState(VK_RBUTTON) | GetAsyncKeyState(VK_MBUTTON)) & 0x8000;
}

bool isRealMouse(const MSLLHOOKSTRUCT& info) {
#ifdef STEADYHAND_TEST_INPUT
    if (info.dwExtraInfo == STEADYHAND_TEST_INPUT) return true;
#endif
    // Touch and pen reach mouse hooks as mouse messages with this documented signature.
    const bool touchOrPen = (info.dwExtraInfo & 0xFFFFFF00) == 0xFF515700;
    return !(info.flags & LLMHF_INJECTED) && !touchOrPen;
}

}  // namespace

PointerService::PointerService() : pointer_(displayAt, steady::kDefaultSteadiness) {
    service = this;
    LARGE_INTEGER f;
    QueryPerformanceFrequency(&f);
    frequency_ = f.QuadPart;
    settingsChanged_ = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    quit_ = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    timer_ = CreateWaitableTimerExW(nullptr, nullptr, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS);
    if (!timer_) timer_ = CreateWaitableTimerW(nullptr, FALSE, nullptr);  // before Windows 10 version 1803
    thread_ = std::thread([this] { run(); });
}

PointerService::~PointerService() {
    SetEvent(quit_);
    thread_.join();
    for (HANDLE h : {settingsChanged_, quit_, timer_}) CloseHandle(h);
    service = nullptr;
}

void PointerService::apply(const PointerSettings& settings) {
    {
        std::lock_guard lock(mutex_);
        requested_ = settings;
    }
    SetEvent(settingsChanged_);
}

PointerStatus PointerService::status() {
    std::lock_guard lock(mutex_);
    return status_;
}

void PointerService::run() {
    SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);
    const HANDLE events[] = {quit_, settingsChanged_, timer_};
    for (;;) {
        // Hook calls arrive while this thread waits for or reads messages.
        const DWORD woke = MsgWaitForMultipleObjectsEx(3, events, INFINITE, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
        if (woke == WAIT_OBJECT_0) break;
        if (woke == WAIT_OBJECT_0 + 1) configure();
        if (woke == WAIT_OBJECT_0 + 2 && hook_) tick();
        MSG msg;
        while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) DispatchMessageW(&msg);
    }
    setHook(false);
}

void PointerService::configure() {
    const bool wasActive = hook_ != nullptr;
    {
        std::lock_guard lock(mutex_);
        settings_ = requested_;
    }
    pointer_.setSteadiness(settings_.steadiness);
    pointer_.setSteadying(settings_.steadying);
    pointer_.setPractice(settings_.practice);

    if (settings_.active() && !wasActive) {
        GetCursorPos(&placed_);
        pointer_.start(cursor());
        dwell_.cancel(cursor());
        setHook(true);
    } else if (!settings_.active()) {
        setHook(false);
        CancelWaitableTimer(timer_);
    }
    dwell_.setTime(settings_.steadying ? settings_.autoClick / 10.0 : 0, cursor());
    if (hook_) {
        idle_ = true;
        wake();
    }
    publish();
}

void PointerService::setHook(bool on) {
    if (hook_) UnhookWindowsHookEx(hook_);
    hook_ = on ? SetWindowsHookExW(WH_MOUSE_LL, hookProc, GetModuleHandleW(nullptr), 0) : nullptr;
    hookedAt_ = GetTickCount64();
    unexplainedMoves_ = 0;
}

LRESULT CALLBACK PointerService::hookProc(int code, WPARAM message, LPARAM data) {
    if (code == HC_ACTION && service && service->onMouse(message, *reinterpret_cast<MSLLHOOKSTRUCT*>(data))) return 1;
    return CallNextHookEx(nullptr, code, message, data);
}

/** Returns true to stop Windows from moving the cursor itself. */
bool PointerService::onMouse(WPARAM message, const MSLLHOOKSTRUCT& info) {
    if (!isRealMouse(info)) return false;
    unexplainedMoves_ = 0;
    switch (message) {
        case WM_MOUSEMOVE: {
            if (cursorHidden()) {
                dwell_.cancel(cursor());
                return false;
            }
            adoptCursor();
            // The hook reports where the cursor would go, with the user's speed and
            // acceleration settings already applied.
            pointer_.move(info.pt.x - placed_.x, info.pt.y - placed_.y);
            wake();
            return true;
        }
        case WM_LBUTTONDOWN:
        case WM_RBUTTONDOWN:
        case WM_MBUTTONDOWN:
            pressedAt_ = GetTickCount64();
            pointer_.press();
            dwell_.cancel(cursor());
            wake();
            return false;
        case WM_LBUTTONUP:
        case WM_RBUTTONUP:
        case WM_MBUTTONUP:
            pointer_.release();
            return false;
        case WM_MOUSEWHEEL:
        case WM_MOUSEHWHEEL:
            dwell_.cancel(cursor());  // scrolling to read, not aiming
            return false;
        default:
            return false;
    }
}

/** Follows the cursor if another program moved it. */
void PointerService::adoptCursor() {
    POINT cursor;
    if (!GetCursorPos(&cursor)) return;  // for example, on the lock screen
    if (cursor.x == placed_.x && cursor.y == placed_.y) return;
    pointer_.shift(cursor.x - placed_.x, cursor.y - placed_.y);
    placed_ = cursor;
    dwell_.cancel(this->cursor());  // only the hand may aim a click
    unexplainedMoves_++;
}

/** Clicks once the steadied pointer has rested long enough. */
void PointerService::autoClick(double seconds) {
    if (anyButtonDown()) dwell_.cancel(cursor());
    if (!dwell_.advance(cursor(), seconds) || cursorHidden()) return;
    // Simulated input names physical buttons, so follow the user's left/right swap.
    const bool swapped = GetSystemMetrics(SM_SWAPBUTTON) != 0;
    INPUT click[2]{};
    click[0].type = click[1].type = INPUT_MOUSE;
    click[0].mi.dwFlags = swapped ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_LEFTDOWN;
    click[1].mi.dwFlags = swapped ? MOUSEEVENTF_RIGHTUP : MOUSEEVENTF_LEFTUP;
    SendInput(2, click, sizeof(INPUT));
}

/** Starts the 120 Hz clock if it was resting. */
void PointerService::wake() {
    lastMoveAt_ = GetTickCount64();
    if (!idle_) return;
    idle_ = false;
    lastSample_ = now();
    schedule();
}

void PointerService::schedule() {
    LARGE_INTEGER due;  // negative means relative, in 100 ns units
    if (idle_) {
        due.QuadPart = -10000LL * kIdlePollMs;
    } else {
        const LONGLONG next = lastSample_ + LONGLONG(frequency_ / steady::kSampleRate);
        due.QuadPart = -std::max<LONGLONG>(1, (next - now()) * 10'000'000 / frequency_);
    }
    SetWaitableTimer(timer_, &due, 0, nullptr, nullptr, FALSE);
}

void PointerService::tick() {
    adoptCursor();
    // Windows removes a slow hook without saying so. Then the cursor moves and the hook hears nothing.
    if (unexplainedMoves_ >= kHookLostAfter && GetTickCount64() - hookedAt_ > 2000) setHook(true);
    if (!hook_) {
        publish();
        return;
    }

    if (!idle_) {
        const double period = frequency_ / steady::kSampleRate;
        LONGLONG samples = LONGLONG((now() - lastSample_) / period);
        if (samples > kMaxCatchUp) {
            lastSample_ = now();
            samples = 1;
        } else {
            lastSample_ += LONGLONG(samples * period);
        }
        if (samples > 0) {
            const Point p = pointer_.advance(int(samples));
            const POINT to{std::lround(p.x), std::lround(p.y)};
            if ((to.x != placed_.x || to.y != placed_.y) && !cursorHidden()) {
                // A waiting movement was measured from the cursor's present position, so take it first.
                MSG msg;
                PeekMessageW(&msg, nullptr, 0, 0, PM_NOREMOVE | PM_QS_SENDMESSAGE);
                if (SetCursorPos(to.x, to.y)) GetCursorPos(&placed_);  // Windows may confine it
            }
            autoClick(samples / steady::kSampleRate);
        }
        const ULONGLONG t = GetTickCount64();
        // The release can be missed, for example when a password prompt takes over the screen.
        if (t - pressedAt_ > 100 && !anyButtonDown()) pointer_.release();
        if (t - lastMoveAt_ > kIdleAfterMs && settings_.practice == 0 && !anyButtonDown() && !dwell_.pending()) idle_ = true;
        if (++ticksSincePublish_ >= 4) publish();
    }
    schedule();
}

void PointerService::publish() {
    ticksSincePublish_ = 0;
    std::lock_guard lock(mutex_);
    status_.hooked = hook_ != nullptr || !settings_.active();
    status_.dwell = hook_ ? dwell_.progress() : 0;
    status_.cursor = placed_;
    status_.touched = pointer_.touched();
    status_.reading = pointer_.reading();
    status_.trail.assign(pointer_.trail().begin(), pointer_.trail().end());
}
