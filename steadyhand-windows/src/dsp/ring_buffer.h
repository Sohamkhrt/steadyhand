#pragma once
#include <algorithm>
#include <vector>

namespace steady {

struct Point {
    double x = 0;
    double y = 0;
};

struct PlanarSignal {
    std::vector<double> x;
    std::vector<double> y;
};

/** Fixed-size history of planar samples. Oldest values are overwritten. */
class PlanarRing {
public:
    explicit PlanarRing(size_t capacity) : samples_(capacity) {}

    size_t length() const { return count_; }

    void push(double x, double y) {
        samples_[head_] = {x, y};
        head_ = (head_ + 1) % samples_.size();
        if (count_ < samples_.size()) count_++;
    }

    void clear() { head_ = count_ = 0; }

    /** The latest `n` samples in time order. */
    PlanarSignal latest(size_t n) const {
        const size_t m = std::min(n, count_);
        PlanarSignal out{std::vector<double>(m), std::vector<double>(m)};
        size_t i = (head_ + samples_.size() - m) % samples_.size();
        for (size_t k = 0; k < m; k++) {
            out.x[k] = samples_[i].x;
            out.y[k] = samples_[i].y;
            i = (i + 1) % samples_.size();
        }
        return out;
    }

private:
    std::vector<Point> samples_;
    size_t head_ = 0;
    size_t count_ = 0;
};

}  // namespace steady
