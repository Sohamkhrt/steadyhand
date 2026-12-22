#pragma once
#include <optional>
#include <vector>

#include "core/dwell.h"
#include "core/steady_pointer.h"

struct PointerSettings {
    bool steadying = false;
    int steadiness = steady::kDefaultSteadiness;
    /** Index into kTremorPresets. */
    int practice = 0;
    /** Rest the steadied pointer this long to click, tenths of a second. 0 is off. */
    int autoClick = 0;

    bool active() const { return steadying || practice != 0; }
};

/** What the filter is doing, for the window. */
struct SessionStatus {
    bool touched = false;
    std::optional<steady::TremorReading> reading;
    std::vector<steady::TrailPoint> trail;
    /** Progress towards an auto-click, 0 to 1. */
    double dwell = 0;
};

/**
 * The part of steadying that is the same on every system: runs the filter at 120 Hz and says
 * where the cursor belongs and when to click. The caller feeds it the hand's movement and
 * does the moving and clicking. All times are in seconds, from any steady clock.
 */
class Session {
public:
    explicit Session(steady::SteadyPointer::DisplayAt displayAt);

    /** `cursor` is where the cursor is now; it matters when steadying starts. */
    void configure(const PointerSettings& settings, steady::Point cursor, double now);

    void move(double dx, double dy, double now);
    void press(double now);
    void release();
    void scroll();
    /** Another program moved the cursor. */
    void cursorMovedTo(steady::Point cursor);

    struct Step {
        /** Where to put the cursor, in whole units. */
        steady::Point cursor;
        bool click;
    };
    /** Runs the samples that are due. Empty if there are none, or the pointer is at rest. */
    std::optional<Step> advance(double now);
    /** When to call `advance` next. Empty while the pointer is at rest. */
    std::optional<double> nextDue() const;

    steady::Point cursor() const { return placed_; }
    SessionStatus status() const;

private:
    void wake(double now);

    PointerSettings settings_;
    steady::SteadyPointer pointer_;
    steady::DwellClicker dwell_;
    steady::Point placed_;
    bool running_ = false, idle_ = true;
    int buttonsDown_ = 0;
    double lastSample_ = 0, lastMove_ = 0;
};
