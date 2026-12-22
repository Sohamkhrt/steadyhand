#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <numbers>

#include "ring_buffer.h"

namespace steady {

struct KalmanTuning {
    /** Process noise Q: standard deviation of intended acceleration, px/s^2. Higher follows faster. */
    double q;
    /** Measurement noise R: variance of the pointer reading, px^2. Higher trusts the model more. */
    double r;
};

/**
 * Adaptive Kalman filter that separates intended movement from tremor.
 *
 * Each axis has the state [position, velocity, tremor, tremor quadrature]. The first pair
 * models the intended path; the second is a damped oscillator at the tremor frequency. The
 * mouse reports position + tremor + noise. x and y share one covariance and one gain.
 */
class TremorKalman {
public:
    TremorKalman(double sampleRate, KalmanTuning tuning, double tremorHz)
        : dt_(1 / sampleRate), tuning_(tuning) {
        setTremor(tremorHz, 1);
        reset(0, 0);
    }

    void setTuning(KalmanTuning tuning) { tuning_ = tuning; }

    /** Re-centres the oscillator on the measured tremor. `variance` is per axis, px^2. */
    void setTremor(double hz, double variance) {
        const double damping = std::exp(-dt_ / kCoherenceS);
        const double c = damping * std::cos(2 * std::numbers::pi * hz * dt_);
        const double s = damping * std::sin(2 * std::numbers::pi * hz * dt_);
        F_ = {1, dt_, 0, 0,  //
              0, 1,   0, 0,  //
              0, 0,   c, -s,  //
              0, 0,   s, c};
        tremorVariance_ = std::max(variance, 0.05);
    }

    void reset(double x, double y) {
        sx_ = {x, 0, 0, 0};
        sy_ = {y, 0, 0, 0};
        P_.fill(0);
        P_[0] = 25;
        P_[5] = 1e4;
        P_[10] = 25;
        P_[15] = 25;
        nis_ = scale_ = 1;
    }

    Point update(double zx, double zy) {
        predictState(sx_);
        predictState(sy_);
        predictCovariance();

        // H = [1 0 1 0]
        const double s = P_[0] + P_[2] + P_[8] + P_[10] + tuning_.r;
        Vec K;
        for (int i = 0; i < N; i++) K[i] = (P_[i * N] + P_[i * N + 2]) / s;

        const double ex = zx - (sx_[0] + sx_[2]);
        const double ey = zy - (sy_[0] + sy_[2]);
        for (int i = 0; i < N; i++) {
            sx_[i] += K[i] * ex;
            sy_[i] += K[i] * ey;
        }

        // P = P - K (H P), then symmetrise to stop round-off drift.
        Vec h;
        for (int j = 0; j < N; j++) h[j] = P_[j] + P_[2 * N + j];
        for (int i = 0; i < N; i++)
            for (int j = 0; j < N; j++) P_[i * N + j] -= K[i] * h[j];
        for (int i = 0; i < N; i++)
            for (int j = i + 1; j < N; j++) P_[i * N + j] = P_[j * N + i] = 0.5 * (P_[i * N + j] + P_[j * N + i]);

        // The normalised squared error averages 1 when the model fits. A sustained excess
        // means a deliberate fast move, so open up Q.
        const double a = 1 - std::exp(-dt_ / kAdaptS);
        nis_ += a * ((ex * ex + ey * ey) / (2 * s) - nis_);
        scale_ = std::clamp(nis_, 1.0, kMaxScale);
        return {sx_[0], sy_[0]};
    }

private:
    static constexpr int N = 4;
    using Vec = std::array<double, N>;
    using Mat = std::array<double, N * N>;

    /** How long the model expects a tremor to keep its phase, s. */
    static constexpr double kCoherenceS = 0.6;
    /** Smoothing time of the statistic that drives adaptation, s. */
    static constexpr double kAdaptS = 0.06;
    static constexpr double kMaxScale = 40;

    void predictState(Vec& s) const {
        s[0] += s[1] * dt_;
        const double a = F_[10] * s[2] + F_[11] * s[3];
        s[3] = F_[14] * s[2] + F_[15] * s[3];
        s[2] = a;
    }

    void predictCovariance() {
        Mat tmp;
        for (int i = 0; i < N; i++)
            for (int j = 0; j < N; j++) {
                double sum = 0;
                for (int k = 0; k < N; k++) sum += F_[i * N + k] * P_[k * N + j];
                tmp[i * N + j] = sum;
            }
        for (int i = 0; i < N; i++)
            for (int j = 0; j < N; j++) {
                double sum = 0;
                for (int k = 0; k < N; k++) sum += tmp[i * N + k] * F_[j * N + k];
                P_[i * N + j] = sum;
            }

        // White acceleration held over one step, scaled by the adaptation factor.
        const double accel = tuning_.q * tuning_.q * scale_;
        const double dt2 = dt_ * dt_;
        P_[0] += accel * dt2 * dt2 / 4;
        P_[1] += accel * dt2 * dt_ / 2;
        P_[4] += accel * dt2 * dt_ / 2;
        P_[5] += accel * dt2;

        // Oscillator noise that holds its long-run variance at the measured tremor variance.
        const double drive = tremorVariance_ * (1 - std::exp(-2 * dt_ / kCoherenceS));
        P_[10] += drive;
        P_[15] += drive;
    }

    double dt_;
    KalmanTuning tuning_;
    Vec sx_{}, sy_{};
    Mat P_{}, F_{};
    double tremorVariance_ = 1, nis_ = 1, scale_ = 1;
};

}  // namespace steady
