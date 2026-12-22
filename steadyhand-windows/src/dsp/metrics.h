#pragma once
#include <optional>

#include "fft.h"

namespace steady {

/** RMS below this is treated as a steady hand: about the resolution of a mouse. */
constexpr double kMinTremorRmsPx = 1;

struct TremorReading {
    /** Dominant tremor frequency, or empty when no rhythmic tremor is present. */
    std::optional<double> peakHz;
    /** RMS displacement of the removed signal inside 4-12 Hz, px. */
    double tremorRms = 0;
    /** Share of 4-12 Hz movement removed, percent. Empty when there is none to remove. */
    std::optional<double> suppression;
};

TremorReading readingFromSpectra(const Spectrum& raw, const Spectrum& filtered, const Spectrum& residual);

}  // namespace steady
