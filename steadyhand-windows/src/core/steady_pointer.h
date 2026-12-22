#pragma once
#include <deque>
#include <functional>

#include "../dsp/pipeline.h"
#include "../dsp/tremor_simulator.h"

namespace steady {

struct Rect {
    double left, top, right, bottom;
};

struct TrailPoint {
    Point hand;
    Point steady;
};

/**
 * Decides where the system cursor should be. Knows nothing about Windows: the hook feeds it
 * mouse movement and moves the real cursor to what `advance` returns.
 *
 * `hand_` is where an unfiltered cursor would be. The filter works in coordinates shifted
 * by `origin_`, so the cursor can be re-anchored (after a click, or when another program
 * moves it) without the filter seeing a jump.
 */
class SteadyPointer {
public:
    /** Bounds of the display nearest to a point. */
    using DisplayAt = std::function<Rect(Point)>;

    SteadyPointer(DisplayAt displayAt, double steadiness);

    void setSteadiness(double steadiness);
    void setSteadying(bool on) { steadying_ = on; }
    void setPractice(size_t preset) { practice_ = &kTremorPresets[preset]; }

    /** Starts from the cursor's current position with an empty history. */
    void start(Point cursor);
    /** The mouse moved by this much. */
    void move(double dx, double dy);
    /** Another program moved the cursor by this much. */
    void shift(double dx, double dy);
    /** While a button is down the cursor holds still, until the hand clearly drags. */
    void press();
    void release();
    /** Runs the filter for `samples` ticks of kSampleRate and returns the cursor position. */
    Point advance(int samples);

    bool touched() const { return touched_; }
    const std::optional<TremorReading>& reading() const { return pipeline_.reading(); }
    /** The last second of movement. */
    const std::deque<TrailPoint>& trail() const { return trail_; }

private:
    void letGo();

    DisplayAt displayAt_;
    TremorPipeline pipeline_;
    TremorSimulator simulator_{kSampleRate};
    const TremorPreset* practice_ = &kTremorPresets[0];
    double steadiness_;
    /** Tremor size, px. Fades slowly, because a fast movement hides the tremor for a moment. */
    double tremorPx_ = 0;
    bool steadying_ = true;
    bool touched_ = false;
    bool holding_ = false;
    Point hand_, lastHand_, origin_, target_, anchor_;
    std::deque<TrailPoint> trail_;
};

}  // namespace steady
