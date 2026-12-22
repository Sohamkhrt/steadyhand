#pragma once
#include <cmath>
#include <numbers>

namespace steady {

/** Second-order IIR sections (RBJ Audio EQ Cookbook). */
struct BiquadCoefficients {
    double b0, b1, b2, a1, a2;
};

inline BiquadCoefficients lowpassCoefficients(double cutoffHz, double sampleRate) {
    const double w0 = 2 * std::numbers::pi * cutoffHz / sampleRate;
    const double c = std::cos(w0);
    const double alpha = std::sin(w0) / std::numbers::sqrt2;  // Butterworth, Q = 1/sqrt(2)
    const double a0 = 1 + alpha;
    return {(1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0, -2 * c / a0, (1 - alpha) / a0};
}

/** `depth` runs from 0 (no effect) to 1 (complete null), so the notch can fade in with the tremor. */
inline BiquadCoefficients notchCoefficients(double centerHz, double sampleRate, double q, double depth) {
    const double w0 = 2 * std::numbers::pi * centerHz / sampleRate;
    const double c = std::cos(w0);
    const double alpha = std::sin(w0) / (2 * q);
    const double a0 = 1 + alpha;
    const double keep = alpha * (1 - depth);
    return {(1 + keep) / a0, -2 * c / a0, (1 - keep) / a0, -2 * c / a0, (1 - alpha) / a0};
}

/**
 * Direct form I on purpose. Its state is past inputs and outputs, so retuning it while
 * the cursor rests does not move the cursor. Transposed forms would kick it a few pixels.
 */
class Biquad {
public:
    void setCoefficients(const BiquadCoefficients& c) { c_ = c; }

    double process(double x) {
        const double y = c_.b0 * x + c_.b1 * x1_ + c_.b2 * x2_ - c_.a1 * y1_ - c_.a2 * y2_;
        x2_ = x1_;
        x1_ = x;
        y2_ = y1_;
        y1_ = y;
        return y;
    }

    /** Starts in the steady state for a constant input. Every section here has unity gain at 0 Hz. */
    void reset(double value) { x1_ = x2_ = y1_ = y2_ = value; }

private:
    BiquadCoefficients c_{1, 0, 0, 0, 0};
    double x1_ = 0, x2_ = 0, y1_ = 0, y2_ = 0;
};

}  // namespace steady
