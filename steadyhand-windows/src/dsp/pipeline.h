#pragma once
#include <optional>

#include "biquad.h"
#include "kalman.h"
#include "metrics.h"
#include "ring_buffer.h"

namespace steady {

/** Every input is resampled to this rate before filtering, whatever the mouse reports. */
constexpr double kSampleRate = 120;
/** Analysis window: 256 samples, 2.13 seconds. */
constexpr size_t kWindow = 256;
constexpr int kDefaultSteadiness = 40;

struct FilterTuning : KalmanTuning {
    /** Low-pass cutoff used while tremor is present, Hz. */
    double cutoffHz;
};

/** Maps the single Steadiness control (0-100) to filter settings. */
FilterTuning tuningFor(double steadiness);

/**
 * The complete signal chain for one pointer:
 *
 *   raw -> adaptive Kalman -> notch -> low-pass -> filtered
 *   raw - filtered -> Hann window -> FFT -> peak frequency and size
 *                                              |
 *   Kalman oscillator and notch are retuned <--+
 */
class TremorPipeline {
public:
    explicit TremorPipeline(FilterTuning tuning);

    void setTuning(FilterTuning tuning);
    Point process(double x, double y);

    /** Latest measurement, refreshed 10 times a second. Empty for the first half second. */
    const std::optional<TremorReading>& reading() const { return reading_; }

private:
    void analyse();
    /** Fades the tremor stages in and out, so a steady hand keeps a near-direct cursor. */
    void retune(double tremorRms);

    FilterTuning tuning_;
    double trackedHz_ = 6;
    TremorKalman kalman_;
    Biquad notchX_, notchY_, lowX_, lowY_;
    PlanarRing raw_{kWindow}, filtered_{kWindow}, residual_{kWindow};
    double presence_ = 0;
    int sinceAnalysis_ = 0;
    bool started_ = false;
    std::optional<TremorReading> reading_;
};

}  // namespace steady
