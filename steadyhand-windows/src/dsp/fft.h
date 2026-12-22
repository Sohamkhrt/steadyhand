#pragma once
#include <vector>

#include "ring_buffer.h"

namespace steady {

/** Transform length. Shorter windows are zero-padded, giving finer bin spacing. */
constexpr size_t kFftSize = 1024;

struct Spectrum {
    /** Hz between neighbouring bins. */
    double binHz = 0;
    /** One-sided power per bin, px^2, x and y combined. A band's sum is its mean-square displacement. */
    std::vector<double> power;
};

/** In-place radix-2 Cooley-Tukey transform of re + i*im. Both must hold kFftSize values. */
void fft(std::vector<double>& re, std::vector<double>& im);

/**
 * Hann-windowed power spectrum of a planar signal of at most kFftSize samples.
 *
 * x and y go through one complex FFT as x + iy, so the result does not depend on the
 * direction of the shake. Using the magnitude instead would report a straight-line tremor
 * at twice its true frequency.
 */
Spectrum planarSpectrum(PlanarSignal signal, double sampleRate);

}  // namespace steady
