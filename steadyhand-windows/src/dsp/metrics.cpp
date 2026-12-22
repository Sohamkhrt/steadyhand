#include "metrics.h"

#include <algorithm>
#include <cmath>

namespace steady {
namespace {

/** Clinical tremor band, Hz. */
constexpr double kBandLow = 4, kBandHigh = 12;
/** Peaks are searched slightly outside the band so an out-of-band rhythm is reported as such. */
constexpr double kSearchLow = 2.6, kSearchHigh = 13;
/** Share of the energy that must sit within 1.2 Hz of the peak to call it rhythmic. */
constexpr double kMinConcentration = 0.4;

double bandPower(const Spectrum& s, double lowHz, double highHz) {
    const int from = std::max(1, static_cast<int>(std::ceil(lowHz / s.binHz)));
    const int to = std::min(static_cast<int>(s.power.size()) - 1, static_cast<int>(std::floor(highHz / s.binHz)));
    double sum = 0;
    for (int k = from; k <= to; k++) sum += s.power[k];
    return sum;
}

/**
 * Strongest local maximum in the search band. Weighting by f^2 turns displacement power
 * into velocity power, so slow intended movement cannot mask the tremor. A parabola through
 * the log of the top three bins refines the estimate.
 */
std::optional<double> peakFrequency(const Spectrum& s) {
    const auto v = [&](int k) { return s.power[k] * k * k; };
    const int from = std::max(1, static_cast<int>(std::ceil(kSearchLow / s.binHz)));
    const int to = std::min(static_cast<int>(s.power.size()) - 2, static_cast<int>(std::floor(kSearchHigh / s.binHz)));
    int best = -1;
    double bestValue = 0;
    for (int k = from; k <= to; k++) {
        const double p = v(k);
        if (p > bestValue && p >= v(k - 1) && p > v(k + 1)) {
            best = k;
            bestValue = p;
        }
    }
    if (best < 0) return std::nullopt;
    const double l = std::log(s.power[best - 1] + 1e-300);
    const double c = std::log(s.power[best] + 1e-300);
    const double r = std::log(s.power[best + 1] + 1e-300);
    const double curve = l - 2 * c + r;
    const double shift = curve < 0 ? std::clamp(0.5 * (l - r) / curve, -1.5, 1.5) : 0;
    return (best + shift) * s.binHz;
}

}  // namespace

TremorReading readingFromSpectra(const Spectrum& raw, const Spectrum& filtered, const Spectrum& residual) {
    const double rawJitter = std::sqrt(bandPower(raw, kBandLow, kBandHigh));
    const double filteredJitter = std::sqrt(bandPower(filtered, kBandLow, kBandHigh));

    TremorReading out;
    out.tremorRms = std::sqrt(bandPower(residual, kBandLow, kBandHigh));
    out.peakHz = peakFrequency(residual);
    if (out.peakHz) {
        const double near = bandPower(residual, *out.peakHz - 1.2, *out.peakHz + 1.2);
        const double all = bandPower(residual, kSearchLow, kSearchHigh);
        if (std::sqrt(near) < kMinTremorRmsPx || near < kMinConcentration * all) out.peakHz.reset();
    }
    if (rawJitter >= kMinTremorRmsPx) out.suppression = 100 * std::max(0.0, 1 - filteredJitter / rawJitter);
    return out;
}

}  // namespace steady
