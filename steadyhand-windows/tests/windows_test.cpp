/**
 * Checks the running app from outside, as another program. Plays a shaky hand into Windows as
 * relative mouse movement, clicks small targets with SteadyHand off and on, and tries the
 * keyboard shortcuts. Needs a build with STEADYHAND_TEST_INPUT; see tests/run_windows.sh.
 */
#include <windows.h>

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <string>

#include "../src/dsp/pipeline.h"
#include "../src/dsp/tremor_simulator.h"

namespace {

constexpr int kTarget = 28, kClicks = 8, kWindowX = 500, kWindowY = 50;
constexpr int kToggle = 100, kHeadline = 102, kPractice = 109, kAuto = 117;  // control ids in main.cpp

int failures = 0, hits = 0;
double playedHz = 0;  // the simulated rate wanders, so measure what was really played
bool pressed = false;

void check(bool ok, const char* what, double got) {
    printf("%s  %s (%.1f)\n", ok ? "ok  " : "FAIL", what, got);
    fflush(stdout);
    failures += !ok;
}

LRESULT CALLBACK targetProc(HWND h, UINT m, WPARAM w, LPARAM l) {
    const POINT p{short(LOWORD(l)), short(HIWORD(l))};
    RECT r;
    GetClientRect(h, &r);
    if (m == WM_LBUTTONDOWN) pressed = true;
    if (m == WM_LBUTTONUP) {
        hits += pressed && PtInRect(&r, p);
        pressed = false;
    }
    return DefWindowProcW(h, m, w, l);
}

double seconds() {
    LARGE_INTEGER t, f;
    QueryPerformanceCounter(&t);
    QueryPerformanceFrequency(&f);
    return double(t.QuadPart) / double(f.QuadPart);
}

void waitUntil(double t) {
    do {
        MSG msg;
        while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) DispatchMessageW(&msg);
        Sleep(1);
    } while (seconds() < t);
}
void wait(double s) { waitUntil(seconds() + s); }

POINT cursor() {
    POINT p;
    GetCursorPos(&p);
    return p;
}

void mouse(DWORD flags, int dx = 0, int dy = 0) {
    INPUT i{};
    i.type = INPUT_MOUSE;
    i.mi = {dx, dy, 0, flags, 0, STEADYHAND_TEST_INPUT};
    SendInput(1, &i, sizeof i);
}

void shortcut(WORD key) {
    const WORD keys[] = {VK_CONTROL, VK_MENU, key};
    INPUT in[6]{};
    for (int i = 0; i < 6; i++) {
        in[i].type = INPUT_KEYBOARD;
        in[i].ki.wVk = keys[i < 3 ? i : 5 - i];
        in[i].ki.dwFlags = i < 3 ? 0 : KEYEVENTF_KEYUP;
    }
    SendInput(6, in, sizeof(INPUT));
    wait(0.4);
}

HWND app() { return FindWindowW(L"SteadyHandWindow", nullptr); }

std::wstring textOf(int id) {
    wchar_t text[128] = L"";
    SendMessageW(GetDlgItem(app(), id), WM_GETTEXT, 128, reinterpret_cast<LPARAM>(text));
    return text;
}

/** A hand that shakes around the place it aims for, 120 times a second. */
struct Hand {
    double amplitude;
    steady::TremorSimulator tremor{120};
    steady::Point aim{}, sent{};
    double next = seconds();
    steady::TremorPipeline meter{steady::tuningFor(steady::kDefaultSteadiness)};

    void step() {
        const steady::Point s = tremor.next({L"", 5, amplitude});
        const int dx = int(std::lround(aim.x + s.x - sent.x)), dy = int(std::lround(aim.y + s.y - sent.y));
        sent.x += dx;
        sent.y += dy;
        if (dx || dy) mouse(MOUSEEVENTF_MOVE, dx, dy);
        meter.process(sent.x, sent.y);
        if (meter.reading()) playedHz = meter.reading()->peakHz.value_or(0);
        next += 1 / 120.0;
        waitUntil(next);
    }

    /** Moves towards a place on screen the way a person does: look at the cursor, then correct. */
    void reach(double x, double y) {
        for (int pass = 0; pass < 3; pass++) {
            double mx = 0, my = 0;
            for (int i = 0; i < 48; i++) {
                step();
                mx += cursor().x / 48.0;
                my += cursor().y / 48.0;
            }
            const steady::Point from = aim, by{x - mx, y - my};
            for (int i = 1; i <= 50; i++) {
                const double u = i / 50.0, e = u * u * u * (10 - 15 * u + 6 * u * u);
                aim = {from.x + by.x * e, from.y + by.y * e};
                step();
            }
        }
        for (int i = 0; i < 20; i++) step();
    }
};

/** Clicks a small target in several places and returns how many clicks landed. */
int clickTargets(HWND target, double amplitude) {
    SetCursorPos(1000, 450);
    wait(0.2);
    Hand hand{amplitude};
    hits = 0;
    srand(7);
    for (int n = 0; n < kClicks; n++) {
        const int x = 100 + rand() % 800, y = 100 + rand() % 600;
        SetWindowPos(target, nullptr, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER);
        hand.reach(kWindowX + x + kTarget / 2, kWindowY + y + kTarget / 2);
        mouse(MOUSEEVENTF_LEFTDOWN);
        for (int i = 0; i < 12; i++) hand.step();
        mouse(MOUSEEVENTF_LEFTUP);
        wait(0.02);
    }
    return hits;
}

/** Widest distance the cursor strays from where it starts. */
double wander(double s) {
    const POINT start = cursor();
    double widest = 0;
    for (const double end = seconds() + s; seconds() < end; wait(0.004))
        widest = std::fmax(widest, std::hypot(cursor().x - start.x, cursor().y - start.y));
    return widest;
}

/** How far the cursor has gone, moments after a 60 px mouse movement. */
int immediateMove() {
    const POINT a = cursor();
    mouse(MOUSEEVENTF_MOVE, 60, 0);
    return cursor().x - a.x;
}

void testSteadying(HWND target);
void testAutoClick(HWND target);

}  // namespace

/** Expects SteadyHand to be running and off. Pass "auto" to test auto-click instead of steadying. */
int main(int argc, char**) {
    int noAcceleration[3] = {0, 0, 0};
    SystemParametersInfoW(SPI_SETMOUSE, 0, noAcceleration, 0);

    WNDCLASSW c{};
    c.lpfnWndProc = DefWindowProcW;
    c.lpszClassName = L"TargetWindow";
    c.hbrBackground = HBRUSH(COLOR_WINDOW + 1);
    RegisterClassW(&c);
    c.lpfnWndProc = targetProc;
    c.lpszClassName = L"Target";
    c.hbrBackground = HBRUSH(COLOR_HIGHLIGHT + 1);
    RegisterClassW(&c);
    const HWND window = CreateWindowExW(WS_EX_TOPMOST, L"TargetWindow", L"", WS_POPUP | WS_VISIBLE, kWindowX, kWindowY,
                                        1000, 800, nullptr, nullptr, nullptr, nullptr);
    const HWND target = CreateWindowW(L"Target", L"", WS_CHILD | WS_VISIBLE, 0, 0, kTarget, kTarget, window, nullptr,
                                      nullptr, nullptr);
    wait(0.3);

    check(app() && textOf(kToggle) == L"Turn on", "SteadyHand is open and off", 0);
    check(immediateMove() == 60, "off: the mouse is untouched", 0);
    (argc > 1 ? testAutoClick : testSteadying)(target);

    shortcut('Q');
    check(immediateMove() == 60, "Ctrl+Alt+Q makes the mouse normal again", 0);
    wait(2);
    check(!app(), "and quits", 0);
    printf(failures ? "%d FAILED\n" : "all passed\n", failures);
    return failures != 0;
}

namespace {

void testSteadying(HWND target) {
    const int off = clickTargets(target, 32);
    check(off <= kClicks / 2, "off: a shaking hand misses most targets, hits", off);

    shortcut('S');
    check(textOf(kToggle) == L"Turn off", "Ctrl+Alt+S turns it on", 0);
    const int on = clickTargets(target, 32);
    check(on == kClicks, "on: the same hand hits every target, hits", on);
    const double hz = _wtof(textOf(kHeadline).c_str());
    printf("      played %.1f Hz\n", playedHz);
    check(std::abs(hz - playedHz) < 0.15, "on: measures the shake that was played, Hz", hz);

    wait(3.5);  // let the old tremor leave the history and the clock rest
    SetCursorPos(700, 300);
    wait(0.5);
    check(cursor().x == 700 && cursor().y == 300, "on: another program can move the cursor", cursor().x);
    for (int i = 0; i < 50; i++) mouse(MOUSEEVENTF_MOVE, 4, 0), wait(0.008);
    wait(0.8);
    check(std::abs(cursor().x - 900) <= 1, "on: a steady hand lands exactly where it aims", cursor().x);
    mouse(MOUSEEVENTF_LEFTDOWN);
    for (int i = 0; i < 50; i++) mouse(MOUSEEVENTF_MOVE, 4, 0), wait(0.008);
    wait(0.5);
    mouse(MOUSEEVENTF_LEFTUP);
    check(cursor().x > 1070, "on: dragging works", cursor().x);

    shortcut('S');
    check(immediateMove() == 60, "Ctrl+Alt+S turns it off and the mouse is normal again", 0);

    SetCursorPos(1000, 450);
    SendMessageW(GetDlgItem(app(), kPractice + 1), BM_CLICK, 0, 0);
    wait(3);
    const double shaken = wander(1);
    check(shaken > 25, "practice tremor shakes the real cursor, px", shaken);
    shortcut('S');
    wait(3);
    const double steadied = wander(1);
    check(steadied < 6, "and SteadyHand removes it, px", steadied);
}

void testAutoClick(HWND target) {
    const auto putTarget = [&](int x, int y) {
        SetWindowPos(target, nullptr, x - kWindowX - kTarget / 2, y - kWindowY - kTarget / 2, 0, 0, SWP_NOSIZE | SWP_NOZORDER);
        hits = 0;
    };
    const auto restWith = [](Hand& hand, double s) {
        for (int i = 0; i < s * 120; i++) hand.step();
    };
    shortcut('S');
    SetCursorPos(1000, 450);
    wait(0.3);
    Hand hand{32};

    putTarget(800, 300);
    hand.reach(800, 300);
    restWith(hand, 2.5);
    check(hits == 0 && SendMessageW(GetDlgItem(app(), kAuto), BM_GETCHECK, 0, 0) == BST_CHECKED,
          "auto-click is off by default, clicks", hits);

    shortcut('C');
    hand.next = seconds();
    check(SendMessageW(GetDlgItem(app(), kAuto + 2), BM_GETCHECK, 0, 0) == BST_CHECKED, "Ctrl+Alt+C sets it to 1.5 s", 0);
    restWith(hand, 2.5);
    check(hits == 0, "switching it on does not click, clicks", hits);

    putTarget(1200, 600);
    hand.reach(1200, 600);
    restWith(hand, 2);
    check(hits == 1, "a shaking hand rests on a target and clicks it, clicks", hits);
    restWith(hand, 4);
    check(hits == 1, "and only once, clicks", hits);

    putTarget(700, 500);
    hand.reach(700, 500);
    const int before = hits;
    mouse(MOUSEEVENTF_LEFTDOWN);
    restWith(hand, 0.1);
    mouse(MOUSEEVENTF_LEFTUP);
    restWith(hand, 2.5);
    check(hits == before + 1, "pressing the button yourself is not doubled, clicks", hits - before);

    wait(3.5);
    putTarget(1300, 200);
    SetCursorPos(1300, 200);
    wait(2.5);
    check(hits == 0, "a cursor moved by another program is not clicked, clicks", hits);

    shortcut('C');
    putTarget(900, 700);
    hand.next = seconds();
    hand.reach(900, 700);
    restWith(hand, 2.5);
    check(hits == 0, "Ctrl+Alt+C turns it off, clicks", hits);
    shortcut('S');
}

}  // namespace
