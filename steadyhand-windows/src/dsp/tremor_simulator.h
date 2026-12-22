#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <numbers>

#include "ring_buffer.h"

namespace steady {

struct TremorPreset {
    const wchar_t* label;
    double frequencyHz;
    /** Peak displacement along the main axis, px. */
    double amplitudePx;
};

/** Index 0 is off. */
constexpr std::array<TremorPreset, 4> kTremorPresets{{
    {L"Off", 5, 0},
    {L"Parkinsonian", 5, 32},
    {L"Essential", 8, 22},
    {L"Severe", 6.5, 48},
}};

/**
 * Synthetic tremor for trying the app with a steady hand. Its rate and strength wander, it
 * carries a second harmonic, and it traces a slowly turning ellipse. Seeded, so a given
 * seed always produces the same tremor.
 */
class TremorSimulator {
public:
    explicit TremorSimulator(double sampleRate, uint32_t seed = 20261226)
        : dt_(1 / sampleRate), state_(seed), frequency_(dt_, 1.5), amplitude_(dt_, 0.8), direction_(dt_, 2) {}

    /** Displacement for the next sample. */
    Point next(const TremorPreset& preset) {
        constexpr double kTurn = 2 * std::numbers::pi;
        const double hz = preset.frequencyHz * (1 + 0.025 * frequency_.next(gaussian()));
        const double gain = preset.amplitudePx * (1 + 0.14 * amplitude_.next(gaussian()));
        angle_ += 0.5 * direction_.next(gaussian()) * dt_;
        phase_ = std::fmod(phase_ + kTurn * hz * dt_, kTurn);

        const double major = gain * (std::sin(phase_) + 0.12 * std::sin(2 * phase_ + 0.7));
        const double minor = gain * 0.35 * std::sin(phase_ + 1.2);
        const double c = std::cos(angle_), s = std::sin(angle_);
        return {major * c - minor * s, major * s + minor * c};
    }

private:
    /** Mean-reverting random walk with unit long-run variance. */
    class Wander {
    public:
        Wander(double dt, double timeConstantS)
            : keep_(std::exp(-dt / timeConstantS)), kick_(std::sqrt(1 - keep_ * keep_)) {}
        double next(double noise) {
            value_ = value_ * keep_ + kick_ * noise;
            return std::clamp(value_, -2.5, 2.5);
        }

    private:
        double keep_, kick_, value_ = 0;
    };

    /** Mulberry32. */
    double random() {
        state_ += 0x6d2b79f5u;
        uint32_t t = state_;
        t = (t ^ (t >> 15)) * (t | 1);
        t ^= t + (t ^ (t >> 7)) * (t | 61);
        return (t ^ (t >> 14)) / 4294967296.0;
    }

    double gaussian() {
        const double radius = std::sqrt(-2 * std::log(1 - random()));
        return radius * std::cos(2 * std::numbers::pi * random());
    }

    double dt_;
    uint32_t state_;
    double phase_ = 0, angle_ = 0.6;
    Wander frequency_, amplitude_, direction_;
};

}  // namespace steady
