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
  if (mine) { lastEv = l.x; mineN++; if (mode == 3) CGEventSetLocation(e, {setTo, 300}); return e; }
  if (t == kCGEventMouseMoved) { hwN++; double a = l.x - lastEv, b = d - (lastEv - lastHw); sumLoc += a; sumDiff += b; if (std::fabs(a - 1) > 0.5 && !verbose) { if (odd++ < 6) printf("   odd: loc %.1f d %.1f lastEv %.1f lastHw %.1f\n", l.x, d, lastEv, lastHw); } lastEv = lastHw = l.x; }
  if (mode == 0) return nullptr;
  if (mode == 1 || mode == 3) { CGEventSetLocation(e, {setTo, 300}); return e; }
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
  rst("own post at base, rewritten"); hw(5); hw(5); mode = 3; setTo = 400; post(310); spin(0.05); printf(" cursor %.1f\n", cur().x); hw(5); hw(5);
  rst("own click at base, rewritten"); hw(5); hw(5); mode = 3; setTo = 400;
  for (CGEventType t : {kCGEventLeftMouseDown, kCGEventLeftMouseUp}) { CGEventRef e = CGEventCreateMouseEvent(src, t, {310, 300}, kCGMouseButtonLeft); CGEventSetIntegerValueField(e, kCGEventSourceUserData, 77); CGEventPost(kCGHIDEventTap, e); CFRelease(e); }
  spin(0.05); printf(" cursor %.1f\n", cur().x); hw(5); hw(5);
  verbose = false;
  for (int m = 0; m < 3; m++) for (int rep = 0; rep < 3; rep++) {
    rst(m == 1 ? "stress: modify in tap" : m == 2 ? "stress: modify, posts at base" : "stress: posts"); mode = m == 2 ? 3 : m; std::atomic<bool> go = true;
    std::thread hand([&] { for (int i = 0; i < 400; i++) { mouse::move(1, 0); usleep(4000); } usleep(200000); go = false; });
    int k = 0; while (go) { spin(0.0083); setTo = 300 + (k++ % 40); if (m == 0) post(setTo); if (m == 2) post(lastHw); }
    hand.join(); printf("  hw %d mine %d sum by location %.0f by difference %.0f, wrong %d\n", hwN, mineN, sumLoc, sumDiff, odd);
  }
}
