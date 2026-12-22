#include "../pointer_service.h"

#import <ApplicationServices/ApplicationServices.h>
#import <Foundation/Foundation.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <thread>
#include <vector>

// Apple's headers have a Position and a Bounds of their own.
using Position = steady::Point;
using Bounds = steady::Rect;

namespace {

/** Marks the events we post, so that we can tell them from the hand's. */
constexpr int64_t kOurs = 0x57EAD1;
constexpr double kPublishEveryS = 1 / 30.0;
/** How often to check permission and the screens, s. */
constexpr double kCheckEveryS = 1;
/** With no event from the hand for this long, the steadied cursor finishes its path by itself, s. */
constexpr double kHandRestsAfterS = 0.035;
/** How long after the last event the cursor is sure to be where that event put it, s. */
constexpr double kSettledAfterS = 0.05;
/** The cursor is "somewhere else" beyond this distance; smaller differences are rounding. */
constexpr double kElsewherePx = 1.5;

double now() {
    return std::chrono::duration<double>(std::chrono::steady_clock::now().time_since_epoch()).count();
}

Position toPoint(CGPoint p) { return {p.x, p.y}; }
CGPoint toCG(Position p) { return CGPointMake(p.x, p.y); }

Position systemCursor() {
    const CGEventRef e = CGEventCreate(nullptr);
    const Position p = toPoint(CGEventGetLocation(e));
    CFRelease(e);
    return p;
}

constexpr CGEventMask kMouseEvents =
    CGEventMaskBit(kCGEventMouseMoved) | CGEventMaskBit(kCGEventLeftMouseDragged) | CGEventMaskBit(kCGEventRightMouseDragged) |
    CGEventMaskBit(kCGEventOtherMouseDragged) | CGEventMaskBit(kCGEventLeftMouseDown) | CGEventMaskBit(kCGEventLeftMouseUp) |
    CGEventMaskBit(kCGEventRightMouseDown) | CGEventMaskBit(kCGEventRightMouseUp) | CGEventMaskBit(kCGEventOtherMouseDown) |
    CGEventMaskBit(kCGEventOtherMouseUp) | CGEventMaskBit(kCGEventScrollWheel);

/**
 * AXIsProcessTrusted can keep saying yes after SteadyHand is removed from the list in System
 * Settings, so also try to make an event tap, which the system then refuses.
 */
bool mayControlMouse() {
    if (!AXIsProcessTrusted()) return false;
    const auto pass = [](CGEventTapProxy, CGEventType, CGEventRef e, void*) { return e; };
    const CFMachPortRef tap = CGEventTapCreate(kCGSessionEventTap, kCGTailAppendEventTap, kCGEventTapOptionDefault,
                                               CGEventMaskBit(kCGEventOtherMouseDown), pass, nullptr);
    if (!tap) return false;
    CFMachPortInvalidate(tap);
    CFRelease(tap);
    return true;
}

}  // namespace

/**
 * An event tap sees each mouse movement first and changes where it goes, so programs get
 * ordinary mouse events on the steadied path. When the hand stops, a few movements of our own
 * finish the path. Trackpads are steadied too.
 *
 * The system keeps its own idea of where the hand is, which changing an event leaves alone but
 * posting one does not. So our movements are posted from that place and moved to the cursor in the tap;
 * otherwise a real movement at the same moment would be measured from the wrong place.
 */
class PointerService::Worker {
public:
    Worker() {
        thread_ = std::thread([this] { run(); });
        started_.wait(false);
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
        CFRunLoopSourceSignal(wakeUp_);
        CFRunLoopWakeUp(loop_);
    }

    template <void (Worker::*method)()>
    CFRunLoopTimerRef addTimer(double interval) {
        CFRunLoopTimerContext context{0, this, nullptr, nullptr, nullptr};
        const CFRunLoopTimerRef timer = CFRunLoopTimerCreate(
            nullptr, CFAbsoluteTimeGetCurrent() + interval, interval, 0, 0,
            [](CFRunLoopTimerRef, void* self) { (static_cast<Worker*>(self)->*method)(); }, &context);
        CFRunLoopAddTimer(loop_, timer, kCFRunLoopCommonModes);
        return timer;
    }

    void run() {
        @autoreleasepool {
            pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE, 0);
            loop_ = CFRunLoopGetCurrent();
            CFRunLoopSourceContext context{};
            context.info = this;
            context.perform = [](void* self) { static_cast<Worker*>(self)->configure(); };
            wakeUp_ = CFRunLoopSourceCreate(nullptr, 0, &context);
            CFRunLoopAddSource(loop_, wakeUp_, kCFRunLoopCommonModes);
            clock_ = addTimer<&Worker::tick>(1e9);  // set by schedule()
            const CFRunLoopTimerRef checks = addTimer<&Worker::check>(kCheckEveryS);
            source_ = CGEventSourceCreate(kCGEventSourceStateHIDSystemState);
            // Otherwise the system ignores the real mouse for a moment after each event we post.
            CGEventSourceSetLocalEventsSuppressionInterval(source_, 0);
            check();
            started_ = true;
            started_.notify_all();

            while (!quit_) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 1e9, true);

            setTap(false);
            for (CFRunLoopTimerRef t : {clock_, checks}) {
                CFRunLoopTimerInvalidate(t);
                CFRelease(t);
            }
            CFRunLoopSourceInvalidate(wakeUp_);
            CFRelease(wakeUp_);
            CFRelease(source_);
        }
    }

    void configure() {
        {
            std::lock_guard lock(mutex_);
            settings_ = requested_;
        }
        apply();
    }

    /** Makes the event tap match the settings and permission. */
    void apply() {
        const bool wanted = settings_.active() && allowed_;
        if (wanted && !tap_) {
            lastEvent_ = lastHardware_ = systemCursor();
            awaited_ = 0;
        }
        session_.configure(wanted ? settings_ : PointerSettings{}, systemCursor(), now());
        if (wanted != (tap_ != nullptr)) setTap(wanted);
        schedule();
        publish();
    }

    /**
     * Runs every second. If permission is taken away while an event tap is active, macOS can stop
     * delivering all mouse and keyboard input, so the tap must go at once.
     */
    void check() {
        updateScreens();
        const bool allowed = mayControlMouse();
        if (allowed == allowed_ && checked_) return;
        checked_ = true;
        allowed_ = allowed;
        apply();
    }

    void setTap(bool on) {
        if (tap_) {
            CGEventTapEnable(tap_, false);
            CFMachPortInvalidate(tap_);
            CFRelease(tap_);
            tap_ = nullptr;
            rejoin();
        }
        failed_ = false;
        if (!on) return;
        tap_ = CGEventTapCreate(kCGHIDEventTap, kCGHeadInsertEventTap, kCGEventTapOptionDefault, kMouseEvents, onEvent, this);
        failed_ = !tap_;
        if (!tap_) return;
        const CFRunLoopSourceRef source = CFMachPortCreateRunLoopSource(nullptr, tap_, 0);
        CFRunLoopAddSource(loop_, source, kCFRunLoopCommonModes);
        CFRelease(source);
    }

    static CGEventRef onEvent(CGEventTapProxy, CGEventType type, CGEventRef event, void* self) {
        return static_cast<Worker*>(self)->handle(type, event);
    }

    /** Returns the event to pass on. */
    CGEventRef handle(CGEventType type, CGEventRef event) {
        if (type == kCGEventTapDisabledByTimeout || type == kCGEventTapDisabledByUserInput) {
            if (tap_ && mayControlMouse()) CGEventTapEnable(tap_, true);
            return event;
        }
        const Position at = toPoint(CGEventGetLocation(event));
        if (CGEventGetIntegerValueField(event, kCGEventSourceUserData) == kOurs) {
            if (awaited_ > 0) awaited_--;
            seenAt_ = now();
            lastEvent_ = at;
            return atCursor(event);
        }
        switch (type) {
            case kCGEventMouseMoved:
            case kCGEventLeftMouseDragged:
            case kCGEventRightMouseDragged:
            case kCGEventOtherMouseDragged: {
                const Position hand = handMovement(event, at);
                const bool placed = isPlaced(event, at);
                lastEvent_ = lastHardware_ = at;
                seenAt_ = handAt_ = now();
                // Pens and other programs point at a place instead of moving by an amount. Games
                // hide the cursor and read the mouse directly. Leave them all alone.
                if (placed || isPen(event) || !cursorVisible()) {
                    session_.cursorMovedTo(at);
                    return event;
                }
                session_.move(hand.x, hand.y, now());
                const Position before = session_.cursor();
                advance();
                schedule();
                setDifference(event, before);
                return atCursor(event);
            }
            case kCGEventLeftMouseDown:
            case kCGEventRightMouseDown:
            case kCGEventOtherMouseDown:
                button_ = CGMouseButton(CGEventGetIntegerValueField(event, kCGMouseEventButtonNumber));
                buttonsDown_++;
                session_.press(now());
                schedule();
                return atCursor(event);
            case kCGEventLeftMouseUp:
            case kCGEventRightMouseUp:
            case kCGEventOtherMouseUp:
                buttonsDown_ = std::max(0, buttonsDown_ - 1);
                session_.release();
                return atCursor(event);
            case kCGEventScrollWheel:
                session_.scroll();
                return event;
            default:
                return event;
        }
    }

    static bool isMovement(CGEventType type) {
        return type == kCGEventMouseMoved || type == kCGEventLeftMouseDragged || type == kCGEventRightMouseDragged ||
               type == kCGEventOtherMouseDragged;
    }

    /**
     * How far the hand moved. The system's own difference starts at the hand's last event, even if
     * another event has moved the starting place since; the location does not have that problem. At a screen edge the location
     * stops but the difference goes on, and a tremor must not lose half of each swing there.
     */
    Position handMovement(CGEventRef event, Position at) const {
        const auto axis = [&](CGEventField field, double location, double last, double lastHardware) {
            const double byLocation = location - last;
            const double byDifference = CGEventGetDoubleValueField(event, field) - (last - lastHardware);
            return std::abs(byLocation - byDifference) < 2 ? byLocation : byDifference;
        };
        return {axis(kCGMouseEventDeltaX, at.x, lastEvent_.x, lastHardware_.x),
                axis(kCGMouseEventDeltaY, at.y, lastEvent_.y, lastHardware_.y)};
    }

    /** Tells programs that read differences, such as drawing tools, about the steadied movement. */
    void setDifference(CGEventRef event, Position before) const {
        CGEventSetDoubleValueField(event, kCGMouseEventDeltaX, session_.cursor().x - before.x);
        CGEventSetDoubleValueField(event, kCGMouseEventDeltaY, session_.cursor().y - before.y);
    }

    /** Things happen where the steadied cursor is, not where the hand is. */
    CGEventRef atCursor(CGEventRef event) {
        CGEventSetLocation(event, toCG(session_.cursor()));
        return event;
    }

    /** True for a movement made by another program: it goes somewhere, but reports no difference. */
    bool isPlaced(CGEventRef event, Position at) const {
        return CGEventGetIntegerValueField(event, kCGMouseEventDeltaX) == 0 && CGEventGetIntegerValueField(event, kCGMouseEventDeltaY) == 0 &&
               std::hypot(at.x - lastHardware_.x, at.y - lastHardware_.y) >= 2;
    }

    static bool isPen(CGEventRef event) {
        const int64_t subtype = CGEventGetIntegerValueField(event, kCGMouseEventSubtype);
        return subtype == kCGEventMouseSubtypeTabletPoint || subtype == kCGEventMouseSubtypeTabletProximity;
    }

    static bool cursorVisible() {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
        return CGCursorIsVisible();  // deprecated without a replacement
#pragma clang diagnostic pop
    }

    /** Runs the filter up to now, and auto-clicks if it is time. */
    void advance() {
        const auto step = session_.advance(now());
        if (!step || !step->click || !cursorVisible()) return;
        for (const CGEventType type : {kCGEventLeftMouseDown, kCGEventLeftMouseUp}) {
            const CGEventRef e = newEvent(type, lastEvent_, kCGMouseButtonLeft);
            CGEventSetIntegerValueField(e, kCGMouseEventClickState, 1);
            post(e);
        }
        post(newEvent(kCGEventMouseMoved, lastEvent_, kCGMouseButtonLeft));  // the clicks leave the cursor there
    }

    void tick() {
        if (!tap_) return;
        if (now() - handAt_ >= kHandRestsAfterS) {  // otherwise its next event will do this
            adoptCursor();
            const Position before = session_.cursor();
            advance();
            if ((session_.cursor().x != before.x || session_.cursor().y != before.y) && cursorVisible()) {
                const CGEventRef e = newEvent(movementType(), lastEvent_, button_);  // moved to the cursor in the tap
                setDifference(e, before);
                post(e);
            }
        }
        schedule();
        if (now() - publishedAt_ >= kPublishEveryS) publish();
    }

    /**
     * Moves the system's idea of the hand to the cursor, so that the cursor does not jump at the
     * next real movement. A movement to where the cursor already is would be ignored, so go one
     * point aside first.
     */
    void rejoin() {
        const Position to = session_.cursor();
        post(newEvent(movementType(), {to.x > 0 ? to.x - 1 : to.x + 1, to.y}, button_));
        std::this_thread::sleep_for(std::chrono::milliseconds(40));  // two at once would count as none
        post(newEvent(movementType(), to, button_));
    }

    CGEventType movementType() const {
        if (buttonsDown_ == 0) return kCGEventMouseMoved;
        if (button_ == kCGMouseButtonLeft) return kCGEventLeftMouseDragged;
        return button_ == kCGMouseButtonRight ? kCGEventRightMouseDragged : kCGEventOtherMouseDragged;
    }

    CGEventRef newEvent(CGEventType type, Position at, CGMouseButton button) const {
        const CGEventRef e = CGEventCreateMouseEvent(source_, type, toCG(at), button);
        CGEventSetIntegerValueField(e, kCGEventSourceUserData, kOurs);
        return e;
    }

    void post(CGEventRef event) {
        CGEventPost(kCGHIDEventTap, event);
        CFRelease(event);
        awaited_++;
    }

    /** Follows the cursor if another program moved it. */
    void adoptCursor() {
        if (awaited_ > 0 || now() - seenAt_ < kSettledAfterS) return;  // a movement is still on its way
        const Position actual = systemCursor();
        if (std::hypot(actual.x - session_.cursor().x, actual.y - session_.cursor().y) < kElsewherePx) return;
        session_.cursorMovedTo(actual);
        lastEvent_ = actual;
    }

    /** At rest the clock slows down, but keeps looking for programs that move the cursor. */
    void schedule() {
        const double wait = tap_ ? std::max(1e-3, session_.nextDue().value_or(now() + 0.2) - now()) : 1e9;
        CFRunLoopTimerSetNextFireDate(clock_, CFAbsoluteTimeGetCurrent() + wait);
    }

    void updateScreens() {
        CGDirectDisplayID ids[16];
        uint32_t count = 0;
        CGGetActiveDisplayList(16, ids, &count);
        screens_.clear();
        for (uint32_t i = 0; i < count; i++) {
            const CGRect r = CGDisplayBounds(ids[i]);
            screens_.push_back({CGRectGetMinX(r), CGRectGetMinY(r), CGRectGetMaxX(r), CGRectGetMaxY(r)});
        }
    }

    Bounds screenAt(Position p) const {
        Bounds nearest{-1e9, -1e9, 1e9, 1e9};
        double best = INFINITY;
        for (const Bounds& r : screens_) {
            const double d = std::hypot(p.x - std::clamp(p.x, r.left, r.right - 1), p.y - std::clamp(p.y, r.top, r.bottom - 1));
            if (d < best) {
                best = d;
                nearest = r;
            }
        }
        return nearest;
    }

    void publish() {
        publishedAt_ = now();
        std::lock_guard lock(mutex_);
        static_cast<SessionStatus&>(status_) = session_.status();
        status_.state = !allowed_ ? PointerStatus::State::NeedsAccess
                        : failed_ ? PointerStatus::State::Failed
                                  : PointerStatus::State::Ready;
    }

    // Shared with the window's thread, guarded by mutex_.
    std::mutex mutex_;
    PointerSettings requested_;
    PointerStatus status_;
    std::atomic<bool> quit_ = false, started_ = false;

    // Used only on the pointer thread, apart from signal().
    CFRunLoopRef loop_ = nullptr;
    CFRunLoopSourceRef wakeUp_ = nullptr;
    CFRunLoopTimerRef clock_ = nullptr;
    CGEventSourceRef source_ = nullptr;
    CFMachPortRef tap_ = nullptr;
    PointerSettings settings_;
    std::vector<Bounds> screens_;
    Session session_{[this](Position p) { return screenAt(p); }};
    bool allowed_ = false, checked_ = false, failed_ = false;
    /** Where the last event of any kind, and the last one from the hand, happened. */
    Position lastEvent_, lastHardware_;
    /** Events we posted that have not come past the tap yet. */
    int awaited_ = 0;
    /** When the tap last saw any movement, and the hand's. */
    double seenAt_ = 0, handAt_ = 0;
    int buttonsDown_ = 0;
    CGMouseButton button_ = kCGMouseButtonLeft;
    double publishedAt_ = 0;
    std::thread thread_;
};

PointerService::PointerService() : worker_(std::make_unique<Worker>()) {}
PointerService::~PointerService() = default;
void PointerService::apply(const PointerSettings& settings) { worker_->apply(settings); }
PointerStatus PointerService::status() { return worker_->status(); }
