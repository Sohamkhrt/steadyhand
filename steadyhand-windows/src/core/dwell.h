#pragma once
#include <cmath>

#include "../dsp/ring_buffer.h"

namespace steady {

/**
 * Decides when a resting pointer should click. It clicks once per rest: after a click, a
 * press, or anything else that calls `cancel`, the pointer must travel before the next one.
 */
class DwellClicker {
public:
    /** How long to rest before a click, s. Zero turns it off. */
    void setTime(double seconds, Point cursor) {
        if (seconds == time_) return;
        time_ = seconds;
        cancel(cursor);
    }

    /** No click until the pointer has travelled away from here. */
    void cancel(Point cursor) {
        armed_ = false;
        rest_ = cursor;
        elapsed_ = 0;
    }

    /** Call with each new cursor position. Returns true when it is time to click. */
    bool advance(Point cursor, double seconds) {
        if (time_ <= 0) return false;
        if (std::hypot(cursor.x - rest_.x, cursor.y - rest_.y) > (armed_ ? kRestPx : kTravelPx)) {
            armed_ = true;
            rest_ = cursor;
            elapsed_ = 0;
            return false;
        }
        if (!armed_) return false;
        elapsed_ += seconds;
        if (elapsed_ < time_) return false;
        cancel(cursor);
        return true;
    }

    /** True while a rest is being timed. */
    bool pending() const { return time_ > 0 && armed_; }

    /** How full to draw the ring, 0 to 1. Stays 0 for a moment, so it does not flash at every pause. */
    double progress() const {
        return pending() && elapsed_ > kQuietS ? (elapsed_ - kQuietS) / (time_ - kQuietS) : 0;
    }

private:
    /** Drift allowed while resting, px. A steadied tremor stays well inside it. */
    static constexpr double kRestPx = 14;
    /** Distance to travel before the next click, px. */
    static constexpr double kTravelPx = 32;
    static constexpr double kQuietS = 0.3;

    double time_ = 0, elapsed_ = 0;
    bool armed_ = false;
    Point rest_;
};

}  // namespace steady
