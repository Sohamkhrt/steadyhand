#include "fft.h"

#include <array>
#include <cmath>
#include <numbers>
#include <utility>

namespace steady {
namespace {

struct Twiddles {
    std::array<double, kFftSize / 2> cos, sin;
    Twiddles() {
        for (size_t i = 0; i < cos.size(); i++) {
            const double angle = -2 * std::numbers::pi * i / kFftSize;
            cos[i] = std::cos(angle);
            sin[i] = std::sin(angle);
        }
    }
};

/** Subtracts the least-squares straight line, so slow drift does not leak into the tremor band. */
void detrend(std::vector<double>& x) {
    const size_t n = x.size();
    if (n < 2) return;
    const double mid = (n - 1) / 2.0;
    double mean = 0, sxy = 0, sxx = 0;
    for (double v : x) mean += v;
    mean /= n;
    for (size_t i = 0; i < n; i++) {
        const double d = i - mid;
        sxy += d * x[i];
        sxx += d * d;
    }
    for (size_t i = 0; i < n; i++) x[i] -= mean + sxy / sxx * (i - mid);
}

}  // namespace

void fft(std::vector<double>& re, std::vector<double>& im) {
    static const Twiddles w;
    constexpr size_t n = kFftSize;

    for (size_t i = 1, j = 0; i < n; i++) {  // bit-reversal permutation
        size_t bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) {
            std::swap(re[i], re[j]);
            std::swap(im[i], im[j]);
        }
    }
    for (size_t len = 2; len <= n; len <<= 1) {  // butterflies
        const size_t half = len >> 1;
        const size_t stride = n / len;
        for (size_t start = 0; start < n; start += len) {
            for (size_t k = 0; k < half; k++) {
                const double wr = w.cos[k * stride], wi = w.sin[k * stride];
                const size_t a = start + k, b = a + half;
                const double xr = re[b] * wr - im[b] * wi;
                const double xi = re[b] * wi + im[b] * wr;
                re[b] = re[a] - xr;
                im[b] = im[a] - xi;
                re[a] += xr;
                im[a] += xi;
            }
        }
    }
}

Spectrum planarSpectrum(PlanarSignal signal, double sampleRate) {
    const size_t n = signal.x.size();
    detrend(signal.x);
    detrend(signal.y);

    double windowEnergy = 0;
    for (size_t i = 0; i < n; i++) {
        const double w = 0.5 * (1 - std::cos(2 * std::numbers::pi * i / n));  // Hann
        signal.x[i] *= w;
        signal.y[i] *= w;
        windowEnergy += w * w;
    }
    signal.x.resize(kFftSize);
    signal.y.resize(kFftSize);
    fft(signal.x, signal.y);

    const auto energy = [&](size_t k) { return signal.x[k] * signal.x[k] + signal.y[k] * signal.y[k]; };
    const double scale = windowEnergy > 0 ? 1 / (kFftSize * windowEnergy) : 0;
    Spectrum s{sampleRate / kFftSize, std::vector<double>(kFftSize / 2)};
    s.power[0] = energy(0) * scale;
    for (size_t k = 1; k < s.power.size(); k++) s.power[k] = (energy(k) + energy(kFftSize - k)) * scale;
    return s;
}

}  // namespace steady
