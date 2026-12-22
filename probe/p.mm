#import <ApplicationServices/ApplicationServices.h>
#include "../steadyhand-desktop/tests/hand.h"
#include <atomic>
#include <chrono>
#include <cmath>
#include <thread>
#include <unistd.h>
static CFMachPortRef tap; static int mode = 0; static bool verbose = true; static double setTo = 0;
static double lastEv = 0, lastHw = 0, sumLoc = 0, sumDiff = 0; static int odd = 0, hwN = 0, mineN = 0; static double out = 300;
static CGEventSourceRef src;
static CGPoint cur() { CGEventRef e = CGEventCreate(nullptr); CGPoint p = CGEventGetLocation(e); CFRelease(e); return p; }
static CGEventRef cb(CGEventTapProxy, CGEventType t, CGEventRef e, void*) {
  if (t >= kCGEventTapDisabledByTimeout) { printf("disabled\n"); CGEventTapEnable(tap, true); return e; }
  CGPoint l = CGEventGetLocation(e); double d = CGEventGetDoubleValueField(e, kCGMouseEventDeltaX);
  bool mine = CGEventGetIntegerValueField(e, kCGEventSourceUserData) == 77;
  if (verbose) printf("   %s type %d d %.1f loc %.1f cursor %.1f src %lld state %lld uid %lld time %lld\n", mine ? "mine" : "hw", t, d, l.x, cur().x, CGEventGetIntegerValueField(e, kCGEventSourceUnixProcessID), CGEventGetIntegerValueField(e, kCGEventSourceStateID), CGEventGetIntegerValueField(e, kCGEventSourceUserID), CGEventGetTimestamp(e) / 1000000);
  if (mine) { lastEv = l.x; mineN++; return e; }
  if (t == kCGEventMouseMoved) { hwN++; double a = l.x - lastEv, b = d - (lastEv - lastHw); sumLoc += a; sumDiff += b; if (std::fabs(a - 1) > 0.5 && !verbose) { if (odd++ < 6) printf("   odd: loc %.1f d %.1f lastEv %.1f lastHw %.1f\n", l.x, d, lastEv, lastHw); } lastEv = lastHw = l.x; }
  if (mode == 0) return nullptr;
  if (mode == 1) { CGEventSetLocation(e, {setTo, 300}); if (t == kCGEventMouseMoved) lastEv = setTo; return e; }
  return e;
}
static void spin(double s) { CFRunLoopRunInMode(kCFRunLoopDefaultMode, s, false); }
static void post(double x) { CGEventRef e = CGEventCreateMouseEvent(src, kCGEventMouseMoved, {x, 300}, kCGMouseButtonLeft); CGEventSetIntegerValueField(e, kCGEventSourceUserData, 77); CGEventPost(kCGHIDEventTap, e); CFRelease(e); }
static void rst(const char* n) { printf("== %s\n", n); mode = 0; post(300); spin(0.15); lastEv = lastHw = 300; sumLoc = sumDiff = 0; odd = hwN = mineN = 0; }
int main() {
  setvbuf(stdout, 0, _IONBF, 0); mouse::plugIn();
  src = CGEventSourceCreate(kCGEventSourceStateHIDSystemState); CGEventSourceSetLocalEventsSuppressionInterval(src, 0);
  tap = CGEventTapCreate(kCGHIDEventTap, kCGHeadInsertEventTap, kCGEventTapOptionDefault, CGEventMaskBit(kCGEventMouseMoved) | CGEventMaskBit(kCGEventLeftMouseDown) | CGEventMaskBit(kCGEventLeftMouseUp) | CGEventMaskBit(kCGEventLeftMouseDragged), cb, nullptr);
  CFRunLoopAddSource(CFRunLoopGetCurrent(), CFMachPortCreateRunLoopSource(nullptr, tap, 0), kCFRunLoopCommonModes);
  auto hw = [](int d) { mouse::move(d, 0); spin(0.05); };
  rst("modify moves"); hw(5); mode = 1; setTo = 350; hw(5); printf(" cursor %.1f\n", cur().x); hw(5); hw(5); setTo = 360; hw(5); mode = 0; hw(5);
  rst("modify button"); hw(5); hw(5); mode = 1; setTo = 400; mouse::left(true); spin(0.05); printf(" cursor %.1f\n", cur().x); mode = 0; hw(5); mode = 1; mouse::left(false); spin(0.05); mode = 0; hw(5);
  rst("button unmodified"); hw(5); hw(5); mode = 2; mouse::left(true); spin(0.05); printf(" cursor %.1f\n", cur().x); mode = 0; hw(5); mode = 2; mouse::left(false); spin(0.05);
  verbose = false;
  for (int m = 0; m < 2; m++) for (int rep = 0; rep < 3; rep++) {
    rst(m ? "stress: modify in tap" : "stress: posts"); mode = m; std::atomic<bool> go = true;
    std::thread hand([&] { for (int i = 0; i < 400; i++) { mouse::move(1, 0); usleep(4000); } usleep(200000); go = false; });
    int k = 0; while (go) { spin(0.0083); setTo = 300 + (k++ % 40); if (m == 0) post(setTo); }
    hand.join(); printf("  hw %d mine %d sum by location %.0f by difference %.0f, wrong %d\n", hwN, mineN, sumLoc, sumDiff, odd);
  }
}
