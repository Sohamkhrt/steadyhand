// Checks the parts shared by the Mac and Linux apps, without a real mouse.
#include <cmath>
#include <cstdio>

#include "session.h"

using steady::Point;

static int failures = 0;
static void check(bool ok, const char* what, double got = 0) {
    printf("%s  %s (%.4g)\n", ok ? "ok  " : "FAIL", what, got);
    failures += !ok;
}

/** Plays a hand into a session, 120 times a second. */
struct Player {
    Session session{[](Point) { return steady::Rect{-1e9, -1e9, 1e9, 1e9}; }};
    steady::TremorSimulator tremor{120};
    double t = 100, amplitude = 0;
    int clicks = 0;
    Point shake;

    void play(double seconds, double dx = 0) {
        const int n = int(seconds * 120);
        for (int i = 0; i < n; i++) {
            const Point s = tremor.next({L"", 5, amplitude});
            const double mx = s.x - shake.x + dx / n, my = s.y - shake.y;
            if (mx || my) session.move(mx, my, t);
            shake = s;
            t += 1 / 120.0;
            if (const auto step = session.advance(t)) clicks += step->click;
        }
    }
};

int main() {
    const PointerSettings on{true, steady::kDefaultSteadiness, 0, 20};
    {
        Player p;
        p.session.configure(on, {500, 500}, p.t);
        p.play(1, 200);
        p.play(1);
        check(p.session.cursor().x == 700, "a steady hand lands exactly where it aims", p.session.cursor().x);
        check(p.clicks == 0, "no click after 1 s of rest", p.clicks);
        p.play(1.5);
        check(p.clicks == 1, "one click after 2 s of rest", p.clicks);
        p.play(4);
        check(p.clicks == 1 && !p.session.nextDue(), "never a second one, and the clock stops", p.clicks);
        p.play(1, 200);
        p.play(1);
        p.session.press(p.t);
        p.play(0.1);
        p.session.release();
        p.play(4);
        check(p.clicks == 1, "pressing the button yourself cancels the auto-click", p.clicks);
        p.session.cursorMovedTo({50, 60});
        p.play(3);
        check(p.clicks == 1 && p.session.cursor().x == 50, "another program can move the cursor", p.session.cursor().x);
    }
    {
        Player p;
        p.amplitude = 32;
        p.session.configure(on, {0, 0}, p.t);
        p.play(3, 300);
        p.play(1);
        const Point before = p.session.cursor();
        double widest = 0;
        for (int i = 0; i < 100; i++) {
            p.play(1 / 120.0);
            widest = std::fmax(widest, std::hypot(p.session.cursor().x - before.x, p.session.cursor().y - before.y));
        }
        check(widest < 6, "a 32 px shake is held within 6 px", widest);
        p.play(2);
        check(p.clicks == 1, "a shaking hand can auto-click", p.clicks);
        const auto s = p.session.status();
        check(s.reading && s.reading->peakHz && std::abs(*s.reading->peakHz - 5) < 0.4, "and its tremor is measured, Hz",
              s.reading ? s.reading->peakHz.value_or(0) : 0);
        p.session.configure({}, {0, 0}, p.t);
        check(!p.session.nextDue(), "off stops the clock");
    }
    printf(failures ? "%d FAILED\n" : "all passed\n", failures);
    return failures != 0;
}
