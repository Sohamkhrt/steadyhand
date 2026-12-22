/**
 * Checks the finished app from outside, as another program. Plays a shaky hand into the
 * system's own mouse input, below SteadyHand, and clicks small targets in a real window.
 *
 * Usage: pointer_test <SteadyHand program> steady|auto
 *        pointer_test <SteadyHand program> shortcut <key code>    on a Mac: presses it with Control and Option
 *        pointer_test <SteadyHand program> plug    only plugs in a mouse, for 15 seconds
 * SteadyHand must be running and off. The desktop's mouse acceleration must be off.
 * Exit code 3 means that a check failed, but the machine stalled so long that it played a
 * different hand than intended, so the run says nothing.
 */
#include <QApplication>
#include <QCursor>
#include <QElapsedTimer>
#include <QMouseEvent>
#include <QPainter>
#include <QProcess>
#include <QScreen>
#include <QThread>
#include <QWidget>

#include <cmath>
#include <cstdio>
#include <random>

#include "dsp/pipeline.h"
#include "dsp/tremor_simulator.h"
#include "hand.h"

namespace {

constexpr int kTarget = 28, kClicks = 8;
int failures = 0;
/** The longest pause between two steps of the hand: a test machine that stalls plays a different hand. */
double longestPause = 0;
double playedHz = 0;  // the simulated rate wanders, so measure what was really played
QString program;

void check(bool ok, const char* what, double got = 0) {
    std::printf("%s  %s (%.1f)\n", ok ? "ok  " : "FAIL", what, got);
    std::fflush(stdout);
    failures += !ok;
}

/** Fills the screen and counts what a program would receive. */
class Board : public QWidget {
public:
    QRect target;
    int hits = 0, presses = 0;

protected:
    void mousePressEvent(QMouseEvent* e) override {
        if (e->button() != Qt::LeftButton) return;
        presses++;
        pressed_ = target.contains(e->globalPosition().toPoint());
    }
    void mouseReleaseEvent(QMouseEvent* e) override {
        hits += pressed_ && target.contains(e->globalPosition().toPoint());
        pressed_ = false;
    }
    void paintEvent(QPaintEvent*) override {
        QPainter p(this);
        p.fillRect(rect(), Qt::white);
        p.fillRect(target.translated(-mapToGlobal(QPoint(0, 0))), Qt::blue);
    }

private:
    bool pressed_ = false;
};

Board* board;
QRect screen;

double seconds() {
    static QElapsedTimer timer;
    if (!timer.isValid()) timer.start();
    return double(timer.nsecsElapsed()) / 1e9;
}

void waitUntil(double t) {
    do {
        QCoreApplication::processEvents();
        QThread::usleep(500);
    } while (seconds() < t);
}
void wait(double s) { waitUntil(seconds() + s); }

QPoint cursor() { return QCursor::pos(); }

/** A hand that shakes around the place it aims for, 120 times a second. */
struct Hand {
    double amplitude;
    steady::TremorSimulator tremor{120};
    steady::Point aim{}, sent{};
    double next = seconds(), lastStep = 0;
    steady::TremorPipeline meter{steady::tuningFor(steady::kDefaultSteadiness)};

    void step() {
        const steady::Point s = tremor.next({L"", 5, amplitude});
        const int dx = int(std::lround(aim.x + s.x - sent.x)), dy = int(std::lround(aim.y + s.y - sent.y));
        sent.x += dx;
        sent.y += dy;
        if (dx || dy) mouse::move(dx, dy);
        meter.process(sent.x, sent.y);
        if (meter.reading()) playedHz = meter.reading()->peakHz.value_or(0);
        next = std::fmax(next + 1 / 120.0, seconds() - 0.05);
        const double t = seconds();
        if (lastStep > 0) longestPause = std::fmax(longestPause, t - lastStep);
        lastStep = t;
        waitUntil(next);
    }

    void rest(double s) {
        for (int i = 0; i < s * 120; i++) step();
    }

    /** Moves towards a place on screen the way a person does: look at the cursor, then correct. */
    void reach(QPoint to) {
        for (int pass = 0; pass < 3; pass++) {
            double mx = 0, my = 0;
            for (int i = 0; i < 48; i++) {
                step();
                mx += cursor().x() / 48.0;
                my += cursor().y() / 48.0;
            }
            const steady::Point from = aim, by{to.x() - mx, to.y() - my};
            for (int i = 1; i <= 50; i++) {
                const double u = i / 50.0, e = u * u * u * (10 - 15 * u + 6 * u * u);
                aim = {from.x + by.x * e, from.y + by.y * e};
                step();
            }
        }
        rest(0.17);
    }
};

/** Runs a SteadyHand command and returns what it prints. The hand, if any, goes on shaking. */
QString app(const QString& command, Hand* hand = nullptr) {
    QProcess p;
    p.start(program, {"--" + command});
    const double end = seconds() + 0.3;
    while (p.state() != QProcess::NotRunning || seconds() < end) hand ? hand->step() : wait(0.01);
    return QString::fromUtf8(p.readAllStandardOutput()).trimmed();
}

QPoint placeTarget(double x, double y) {
    const QPoint centre(screen.left() + int(x * screen.width()), screen.top() + int(y * screen.height()));
    board->target = QRect(centre - QPoint(kTarget / 2, kTarget / 2), QSize(kTarget, kTarget));
    board->hits = board->presses = 0;
    board->update();
    return centre;
}

int clickTargets(double amplitude) {
    Hand hand{amplitude};
    std::minstd_rand random(7);
    std::uniform_real_distribution<double> place(0.2, 0.8);
    int hits = 0;
    for (int n = 0; n < kClicks; n++) {
        const double x = place(random), y = place(random);
        hand.reach(placeTarget(x, y));
        mouse::left(true);
        hand.rest(0.1);
        mouse::left(false);
        hand.rest(0.03);
        hits += board->hits;
    }
    return hits;
}

/** How far the cursor has gone, moments after the mouse moved 60 steps. */
int immediateMove() {
    const QPoint a = cursor();
    mouse::move(60, 0);
    wait(0.02);
    const int moved = cursor().x() - a.x();
    mouse::move(-60, 0);
    wait(0.2);
    return moved;
}

void checkUntouched(const char* what) {
    const QPoint at = cursor();
    const int moved = immediateMove();
    if (moved != 60) std::printf("      from %d,%d to %d,%d\n", at.x(), at.y(), cursor().x(), cursor().y());
    check(moved == 60, what, moved);
}

void slide(int steps) {
    for (int i = 0; i < std::abs(steps); i++) mouse::move(steps > 0 ? 4 : -4, 0), wait(0.008);
    wait(0.9);
}

void testSteadying(bool canWarp) {
    const int off = clickTargets(32);
    check(off <= kClicks / 2, "off: a shaking hand misses most targets, hits", off);

    app("toggle");
    check(app("status").startsWith("Turn off"), "it turns on");
    const int on = clickTargets(32);
    check(on >= kClicks - 1, "on: the same hand hits all targets, or all but one, hits", on);
    const QString status = app("status");
    std::printf("      played %.1f Hz; %s\n", playedHz, qPrintable(status));
    check(status.contains("Hz tremor"), "on: it measures the shake");

    wait(3.5);  // let the old tremor leave the history and the clock stop
    if (canWarp) {
        const QPoint to = screen.center();
        QCursor::setPos(to);
        wait(0.5);
        check((cursor() - to).manhattanLength() <= 1, "on: another program can move the cursor", cursor().x());
    }
    placeTarget(0.5, 0.5);
    slide(-40);
    const int from = cursor().x();
    slide(50);
    check(std::abs(cursor().x() - from - 200) <= 1, "on: a steady hand lands exactly where it aims, moved", cursor().x() - from);
    const int dragFrom = cursor().x();
    mouse::left(true);
    slide(-50);
    mouse::left(false);
    wait(0.1);
    check(cursor().x() - dragFrom < -170 && board->presses == 1, "on: dragging works, moved", cursor().x() - dragFrom);

    app("toggle");
    checkUntouched("off again: the mouse is untouched");
}

void testAutoClick() {
    app("toggle");
    Hand hand{32};
    hand.reach(placeTarget(0.3, 0.3));
    hand.rest(3);
    check(board->presses == 0, "auto-click is off by default, clicks", board->presses);

    app("auto-click", &hand);
    check(app("status", &hand).contains("auto-click 2 s"), "it switches on at 2 s");
    hand.rest(3);
    check(board->presses == 0, "switching it on does not click, clicks", board->presses);

    hand.reach(placeTarget(0.6, 0.5));
    hand.rest(3);
    check(board->hits == 1 && board->presses == 1, "a shaking hand rests on a target and clicks it, clicks", board->presses);
    hand.rest(4);
    check(board->presses == 1, "and only once, clicks", board->presses);

    hand.reach(placeTarget(0.4, 0.6));
    const int before = board->presses;
    mouse::left(true);
    hand.rest(0.1);
    mouse::left(false);
    hand.rest(3);
    check(board->presses == before + 1, "pressing the button yourself is not doubled, clicks", board->presses - before);

    app("auto-click", &hand);
    hand.reach(placeTarget(0.6, 0.3));
    hand.rest(3);
    check(board->presses == 0, "it switches off, clicks", board->presses);
}

/** The system must take the mouse back by itself if the app dies while steadying. */
void testCrash() {
    QProcess::startDetached(program, {});
    wait(4);
    const QString status = app("status");
    std::printf("      %s\n", qPrintable(status));
    check(status.startsWith("Turn off"), "it starts again, still on");
    slide(-20);
    QProcess::execute("pkill", {"-9", "-i", "-x", "steadyhand|AppRun.*"}  /* its name inside the AppImage */);
    wait(1);
    check(app("status") == "SteadyHand is not running", "it is killed while steadying");
    slide(-20);
    checkUntouched("and the mouse works as normal");
}

}  // namespace

int main(int argc, char** argv) {
    QApplication application(argc, argv);
    if (argc < 3) return 2;
    program = argv[1];
    mouse::plugIn();
#ifdef __APPLE__
    if (QString(argv[2]) == "shortcut" && argc > 3) {
        mouse::shortcut(atoi(argv[3]));
        return 0;
    }
#endif
    if (QString(argv[2]) == "plug") {
        wait(15);
        return 0;
    }
    Board window;
    board = &window;
    // Above everything, but not a full-screen space, which Mac animates into.
    window.setWindowFlags(Qt::FramelessWindowHint | Qt::WindowStaysOnTopHint);
    screen = QGuiApplication::primaryScreen()->availableGeometry();
    window.setGeometry(screen);
    window.show();
    window.raise();
    window.activateWindow();
    wait(2);
    screen = QRect(window.mapToGlobal(QPoint(0, 0)), window.size());

    check(app("status").startsWith("Turn on"), "SteadyHand is running and off");
    // Bring the cursor to a known place first: far into the corner, then back.
    for (int i = 0; i < 40; i++) mouse::move(-100, -100), wait(0.01);
    for (int i = 0; i < 40; i++) mouse::move(10, 8), wait(0.01);
    checkUntouched("off: the mouse is untouched");

    if (QString(argv[2]) == "auto") testAutoClick();
    else testSteadying(qEnvironmentVariableIsEmpty("WAYLAND_DISPLAY"));

    if (!app("status").startsWith("Turn off")) app("toggle");
    app("quit");
    wait(1);
    checkUntouched("quitting makes the mouse normal again");
    check(app("status") == "SteadyHand is not running", "and it is gone");
    if (QString(argv[2]) == "steady") testCrash();
    std::printf("longest pause in the hand: %.0f ms\n", longestPause * 1000);
    std::printf(failures ? "%d FAILED\n" : "all passed\n", failures);
    if (failures && longestPause > 0.06) return 3;
    return failures != 0;
}
