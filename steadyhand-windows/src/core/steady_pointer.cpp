#include "steady_pointer.h"

#include <algorithm>
#include <cmath>

namespace steady {
namespace {

/** A drift this small during a press is a click, not a drag, px. Grows with the tremor. */
constexpr double kMinDragPx = 4, kMaxDragPx = 24;
/** How far the hand may run past a screen edge, so a shaking hand can still rest on it, px. */
constexpr double kMaxOvershootPx = 60;
constexpr double kTremorMemoryS = 5;

Point clampTo(const Rect& r, Point p, double margin) {
    return {std::clamp(p.x, r.left - margin, r.right - 1 + margin),
            std::clamp(p.y, r.top - margin, r.bottom - 1 + margin)};
}

}  // namespace

SteadyPointer::SteadyPointer(DisplayAt displayAt, double steadiness)
    : displayAt_(std::move(displayAt)), pipeline_(tuningFor(steadiness)), steadiness_(steadiness) {}

void SteadyPointer::setSteadiness(double steadiness) {
    steadiness_ = steadiness;
    pipeline_.setTuning(tuningFor(steadiness));
}

void SteadyPointer::start(Point cursor) {
    pipeline_ = TremorPipeline(tuningFor(steadiness_));
    hand_ = lastHand_ = target_ = cursor;
    origin_ = {};
    holding_ = touched_ = false;
    tremorPx_ = 0;
    trail_.clear();
}

void SteadyPointer::move(double dx, double dy) {
    touched_ = true;
    hand_.x += dx;
    hand_.y += dy;
    // Practice tremor is added later, so it needs no room here.
    const double margin = practice_->amplitudePx > 0 ? 0 : std::min(kMaxOvershootPx, 2 * tremorPx_);
    hand_ = clampTo(displayAt_(hand_), hand_, margin);
}

void SteadyPointer::shift(double dx, double dy) {
    for (Point* p : {&hand_, &lastHand_, &origin_, &target_, &anchor_}) {
        p->x += dx;
        p->y += dy;
    }
}

void SteadyPointer::press() {
    if (holding_ || !steadying_) return;
    holding_ = true;
    anchor_ = target_;
}

void SteadyPointer::release() {
    if (holding_) letGo();
}

/** Carries on from where the cursor was held, so it does not jump. */
void SteadyPointer::letGo() {
    holding_ = false;
    const Point held = anchor_;
    shift(held.x - target_.x, held.y - target_.y);
}

Point SteadyPointer::advance(int samples) {
    for (int i = 1; i <= samples; i++) {
        const double t = static_cast<double>(i) / samples;
        const Point shake = simulator_.next(*practice_);
        const Point raw{lastHand_.x + (hand_.x - lastHand_.x) * t + shake.x,
                        lastHand_.y + (hand_.y - lastHand_.y) * t + shake.y};
        const Point f = pipeline_.process(raw.x - origin_.x, raw.y - origin_.y);
        const Point steady{f.x + origin_.x, f.y + origin_.y};
        target_ = steadying_ ? steady : raw;
        trail_.push_back({raw, steady});
        if (trail_.size() > static_cast<size_t>(kSampleRate)) trail_.pop_front();
    }
    lastHand_ = hand_;
    const auto& reading = pipeline_.reading();
    if (reading && reading->peakHz) tremorPx_ = reading->tremorRms;
    else tremorPx_ *= std::exp(-samples / (kSampleRate * kTremorMemoryS));

    if (holding_) {
        const double drag = std::clamp(kMinDragPx + tremorPx_, kMinDragPx, kMaxDragPx);
        if (std::hypot(target_.x - anchor_.x, target_.y - anchor_.y) <= drag) return anchor_;
        letGo();
    }
    return clampTo(displayAt_(target_), target_, 0);
}

}  // namespace steady
