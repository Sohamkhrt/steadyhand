// Checks the filter port and the cursor logic without Windows. Run with tests/run.sh.
#include <cmath>
#include <cstdio>
#include <fstream>

#include "../src/core/dwell.h"
#include "../src/core/steady_pointer.h"

using namespace steady;

static int failures = 0;

static void check(bool ok, const char* what, double got = 0) {
    printf("%s  %s", ok ? "ok  " : "FAIL", what);
    if (got != 0) printf(" (%.4g)", got);
    printf("\n");
    failures += !ok;
}

static void matchesWebApp(const char* path) {
    std::ifstream in(path);
    int preset, steadiness, at, rows = 0;
    double x, y, ox, oy, hz, rms, removed, worst = 0;
    int runPreset = -1, runSteadiness = -1, i = 0;
    std::optional<TremorPipeline> pipeline;
    std::optional<TremorSimulator> simulator;
    while (in >> preset >> steadiness >> at >> x >> y >> ox >> oy >> hz >> rms >> removed) {
        if (preset != runPreset || steadiness != runSteadiness) {
            pipeline.emplace(tuningFor(steadiness));
            simulator.emplace(kSampleRate);
            runPreset = preset;
            runSteadiness = steadiness;
            i = 0;
        }
        Point raw, out;
        for (; i <= at; i++) {
            const Point s = simulator->next(kTremorPresets[preset]);
            raw = {400 + 300 * std::sin(i / 90.0) + s.x, 300 + 200 * std::cos(i / 70.0) + s.y};
            out = pipeline->process(raw.x, raw.y);
        }
        const auto& r = pipeline->reading();
        for (double d : {raw.x - x, raw.y - y, out.x - ox, out.y - oy, (r ? r->peakHz.value_or(-1) : -1) - hz,
                         (r ? r->tremorRms : -1) - rms, (r ? r->suppression.value_or(-1) : -1) - removed})
            worst = std::max(worst, std::abs(d));
        rows++;
    }
    check(rows == 360, "reference file read");
    check(worst < 1e-6, "filter, measurements and simulator match the web app", worst);
}

static Rect twoDisplays(Point p) { return p.x < 1000 ? Rect{0, 0, 1000, 800} : Rect{1000, 0, 2000, 800}; }

static SteadyPointer pointerAt(double x, double y) {
    SteadyPointer p(twoDisplays, 40);
    p.start({x, y});
    return p;
}

/** Shakes the hand in place for `seconds` and returns the last cursor position. */
static Point shake(SteadyPointer& p, double seconds, double amplitude, double* widest = nullptr) {
    Point first{}, out{};
    double before = 0;
    for (int i = 1; i <= seconds * 120; i++) {
        const double now = amplitude * std::sin(2 * std::numbers::pi * 5 * i / 120);
        p.move(now - before, 0);
        before = now;
        out = p.advance(1);
        if (i == 1) first = out;
        if (widest) *widest = std::max(*widest, std::hypot(out.x - first.x, out.y - first.y));
    }
    p.move(-before, 0);
    return out;
}

int main(int, char** argv) {
    matchesWebApp(argv[1]);
    {
        auto p = pointerAt(500, 400);
        shake(p, 4, 25);
        double widest = 0;
        shake(p, 2, 25, &widest);
        check(widest < 6, "a 25 px shake at 5 Hz moves the cursor less than 6 px", widest);
    }
    {
        auto p = pointerAt(500, 400);
        Point out;
        for (int i = 0; i < 100; i++) p.move(3, 1), out = p.advance(1);
        for (int i = 0; i < 60; i++) out = p.advance(1);
        check(std::hypot(out.x - 800, out.y - 500) < 1, "a steady hand ends up exactly where it aimed");
    }
    {
        auto p = pointerAt(500, 400);
        shake(p, 4, 25);
        p.press();
        double widest = 0;
        const Point held = shake(p, 0.4, 25, &widest);
        check(widest == 0, "the cursor holds still during a shaky click");
        p.release();
        const Point after = p.advance(1);
        check(std::hypot(after.x - held.x, after.y - held.y) < 1.5, "and does not jump on release");
    }
    {
        auto p = pointerAt(500, 400);
        p.press();
        Point last{500, 400}, out;
        double biggest = 0;
        for (int i = 0; i < 100; i++) {
            p.move(2, 0);
            out = p.advance(1);
            biggest = std::max(biggest, out.x - last.x);
            last = out;
        }
        check(out.x > 650, "holding the button and moving still drags", out.x);
        check(biggest < 6, "the drag starts smoothly", biggest);
    }
    {
        auto p = pointerAt(500, 400);
        p.shift(200, 100);
        const Point out = p.advance(1);
        check(std::hypot(out.x - 700, out.y - 500) < 0.01, "a cursor moved by another program stays there");
    }
    {
        auto p = pointerAt(500, 400);
        shake(p, 4, 30);
        double before = 0;
        Point out;
        for (int i = 1; i <= 480; i++) {
            const double now = 30 * std::sin(2 * std::numbers::pi * 5 * i / 120);
            p.move(0, now - before - (i <= 80 ? 10 : i <= 240 ? 1 : 0));
            before = now;
            out = p.advance(1);
        }
        check(out.y >= 0 && out.y < 4, "a shaking hand can rest on the screen edge", out.y);
    }
    {
        auto p = pointerAt(500, 400);
        Point out;
        for (int i = 0; i < 200; i++) p.move(5, 0), out = p.advance(1);
        for (int i = 0; i < 60; i++) out = p.advance(1);
        check(std::abs(out.x - 1500) < 1, "the cursor crosses to a second display", out.x);
        for (int i = 0; i < 400; i++) p.move(50, 0), out = p.advance(1);
        check(out.x <= 1999, "and stops at the far edge", out.x);
    }
    {
        DwellClicker d;
        const auto rest = [&](Point at, double seconds) {
            int clicks = 0;
            for (int i = 0; i < seconds * 120; i++) clicks += d.advance(at, 1 / 120.0);
            return clicks;
        };
        check(rest({500, 400}, 5) == 0, "auto-click is off by default");
        d.setTime(1.5, {500, 400});
        check(rest({500, 400}, 5) == 0, "switching auto-click on does not click where the pointer already is");
        check(rest({600, 400}, 1.4) == 0 && d.progress() > 0.8, "a rest fills the ring", d.progress());
        check(rest({600, 400}, 0.2) == 1, "and clicks at the chosen time");
        check(rest({600, 400}, 20) == 0 && d.progress() == 0, "a long rest clicks only once");
        check(rest({620, 400}, 5) == 0, "a small drift does not click again");
        check(rest({700, 400}, 2) == 1, "travelling to a new place does");
        rest({800, 400}, 1.2);
        check(rest({820, 400}, 1.2) == 0, "moving away starts the wait again");
        d.cancel({820, 400});
        check(rest({820, 400}, 5) == 0, "a press or scroll cancels the click");
        int clicks = 0;
        for (int i = 0; i < 600; i++) clicks += d.advance({900.0 + i, 400}, 1 / 120.0);
        check(clicks == 0, "a slowly moving pointer never clicks");
    }
    {
        auto p = pointerAt(500, 400);
        shake(p, 4, 32);
        DwellClicker d;
        d.setTime(1.5, {0, 0});
        int clicks = 0;
        double before = 0;
        for (int i = 1; i <= 360; i++) {
            const double now = 32 * std::sin(2 * std::numbers::pi * 5 * i / 120);
            p.move(now - before, 0);
            before = now;
            clicks += d.advance(p.advance(1), 1 / 120.0);
        }
        check(clicks == 1, "a hand shaking by 32 px can still rest and click once");
    }
    printf(failures ? "%d FAILED\n" : "all passed\n", failures);
    return failures != 0;
}
