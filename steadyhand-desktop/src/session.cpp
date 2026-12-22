#include "session.h"

#include <algorithm>
#include <cmath>

using steady::Point;

namespace {
/** With no movement for this long the filter has settled and the clock can stop, s. */
constexpr double kIdleAfterS = 3;
/** After a stall longer than this many samples, skip ahead instead of replaying it. */
constexpr int kMaxCatchUp = 30;
constexpr double kPeriodS = 1 / steady::kSampleRate;
}  // namespace

Session::Session(steady::SteadyPointer::DisplayAt displayAt)
    : pointer_(std::move(displayAt), steady::kDefaultSteadiness) {}

void Session::configure(const PointerSettings& settings, Point cursor, double now) {
    settings_ = settings;
    pointer_.setSteadiness(settings.steadiness);
    pointer_.setSteadying(settings.steadying);
    pointer_.setPractice(size_t(settings.practice));
    if (settings.active() && !running_) {
        placed_ = cursor;
        pointer_.start(cursor);
        dwell_.cancel(cursor);
        buttonsDown_ = 0;
    }
    running_ = settings.active();
    dwell_.setTime(settings.steadying ? settings.autoClick / 10.0 : 0, placed_);
    if (running_) wake(now);
    else idle_ = true;
}

void Session::wake(double now) {
    lastMove_ = now;
    if (!idle_) return;
    idle_ = false;
    lastSample_ = now;
}

void Session::move(double dx, double dy, double now) {
    pointer_.move(dx, dy);
    wake(now);
}

void Session::press(double now) {
    buttonsDown_++;
    pointer_.press();
    dwell_.cancel(placed_);
    wake(now);
}

void Session::release() {
    buttonsDown_ = std::max(0, buttonsDown_ - 1);
    if (buttonsDown_ == 0) pointer_.release();
}

/** Scrolling is reading, not aiming. */
void Session::scroll() { dwell_.cancel(placed_); }

void Session::cursorMovedTo(Point cursor) {
    pointer_.shift(cursor.x - placed_.x, cursor.y - placed_.y);
    placed_ = cursor;
    dwell_.cancel(cursor);  // only the hand may aim a click
}

std::optional<double> Session::nextDue() const {
    if (!running_ || idle_) return std::nullopt;
    return lastSample_ + kPeriodS;
}

std::optional<Session::Step> Session::advance(double now) {
    if (!running_ || idle_) return std::nullopt;
    // The small allowance stops a timer that fires a moment early from skipping a turn.
    int samples = int((now - lastSample_) / kPeriodS + 0.05);
    if (samples <= 0) return std::nullopt;
    if (samples > kMaxCatchUp) {
        lastSample_ = now;
        samples = 1;
    } else {
        lastSample_ += samples * kPeriodS;
    }

    const Point p = pointer_.advance(samples);
    placed_ = {std::round(p.x), std::round(p.y)};
    if (buttonsDown_ > 0) dwell_.cancel(placed_);
    const bool click = dwell_.advance(placed_, samples * kPeriodS);
    if (now - lastMove_ > kIdleAfterS && settings_.practice == 0 && buttonsDown_ == 0 && !dwell_.pending()) idle_ = true;
    return Step{placed_, click};
}

SessionStatus Session::status() const {
    if (!running_) return {};
    return {pointer_.touched(), pointer_.reading(), {pointer_.trail().begin(), pointer_.trail().end()}, dwell_.progress()};
}
