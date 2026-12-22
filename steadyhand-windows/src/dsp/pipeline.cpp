#include "pipeline.h"

#include <algorithm>
#include <cmath>

namespace steady {
namespace {
/** Samples between spectrum updates (10 per second). */
constexpr int kAnalysisInterval = 12;
constexpr double kNotchQ = 0.9;
/** Low-pass cutoff for a hand without tremor, Hz. */
constexpr double kIdleCutoffHz = 14;
}  // namespace

FilterTuning tuningFor(double steadiness) {
    const double t = std::clamp(steadiness, 0.0, 100.0) / 100;
    return {{6000 * std::pow(1500.0 / 6000, t), std::pow(9, t)}, 9 * std::pow(3.5 / 9, t)};
}

TremorPipeline::TremorPipeline(FilterTuning tuning) : tuning_(tuning), kalman_(kSampleRate, tuning, trackedHz_) {
    retune(0);
}

void TremorPipeline::setTuning(FilterTuning tuning) {
    tuning_ = tuning;
    kalman_.setTuning(tuning);
    retune(reading_ ? reading_->tremorRms : 0);
}

Point TremorPipeline::process(double x, double y) {
    if (!started_) {
        started_ = true;
        kalman_.reset(x, y);
        notchX_.reset(x);
        notchY_.reset(y);
        lowX_.reset(x);
        lowY_.reset(y);
    }
    const Point k = kalman_.update(x, y);
    const Point out{lowX_.process(notchX_.process(k.x)), lowY_.process(notchY_.process(k.y))};

    raw_.push(x, y);
    filtered_.push(out.x, out.y);
    residual_.push(x - out.x, y - out.y);
    if (++sinceAnalysis_ >= kAnalysisInterval && raw_.length() >= kWindow / 4) {
        sinceAnalysis_ = 0;
        analyse();
    }
    return out;
}

void TremorPipeline::analyse() {
    const auto spectrumOf = [](const PlanarRing& ring) { return planarSpectrum(ring.latest(kWindow), kSampleRate); };
    reading_ = readingFromSpectra(spectrumOf(raw_), spectrumOf(filtered_), spectrumOf(residual_));
    if (reading_->peakHz) trackedHz_ += 0.35 * (*reading_->peakHz - trackedHz_);
    retune(reading_->peakHz ? reading_->tremorRms : 0);
}

void TremorPipeline::retune(double tremorRms) {
    const double target = std::clamp((tremorRms - kMinTremorRmsPx) / (2 * kMinTremorRmsPx), 0.0, 1.0);
    presence_ += 0.5 * (target - presence_);
    const double cutoff = kIdleCutoffHz * std::pow(tuning_.cutoffHz / kIdleCutoffHz, presence_);
    const auto notch = notchCoefficients(trackedHz_, kSampleRate, kNotchQ, presence_);
    const auto low = lowpassCoefficients(cutoff, kSampleRate);
    notchX_.setCoefficients(notch);
    notchY_.setCoefficients(notch);
    lowX_.setCoefficients(low);
    lowY_.setCoefficients(low);
    kalman_.setTremor(trackedHz_, tremorRms * tremorRms / 2);
}

}  // namespace steady
