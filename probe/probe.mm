#import <ApplicationServices/ApplicationServices.h>
#import <IOKit/IOKitLib.h>
#import <IOKit/hidsystem/IOHIDLib.h>
#import <IOKit/hidsystem/IOHIDShared.h>
#include <signal.h>
#include <sys/wait.h>
#include <unistd.h>
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
static bool swallow = true; static CFMachPortRef tap; static bool log_ = true;
static CGPoint cur() { CGEventRef e = CGEventCreate(nullptr); CGPoint p = CGEventGetLocation(e); CFRelease(e); return p; }
static CGEventRef cb(CGEventTapProxy, CGEventType t, CGEventRef e, void*) {
  if (t >= kCGEventTapDisabledByTimeout) { printf("tap disabled\n"); return e; }
  CGPoint l = CGEventGetLocation(e);
  bool mine = CGEventGetIntegerValueField(e, kCGEventSourceUserData) == 77;
  if (log_) printf("   %s type %u d %.2f,%.2f unacc %.2f loc %.1f,%.1f cursor %.1f sub %lld pid %lld\n", mine ? "mine" : "hw  ", t, CGEventGetDoubleValueField(e, kCGMouseEventDeltaX), CGEventGetDoubleValueField(e, kCGMouseEventDeltaY),
         CGEventGetDoubleValueField(e, (CGEventField)170), l.x, l.y, cur().x, CGEventGetIntegerValueField(e, kCGMouseEventSubtype), CGEventGetIntegerValueField(e, kCGEventSourceUnixProcessID));
  return mine || !swallow ? e : nullptr;
}
static void spin(double s) { CFRunLoopRunInMode(kCFRunLoopDefaultMode, s, false); }
static io_connect_t hid;
static void hw(int type, int dx) { NXEventData d{}; if (type == NX_MOUSEMOVED || type == NX_LMOUSEDRAGGED) d.mouseMove.dx = dx; else { d.mouse.click = 1; d.mouse.buttonNumber = 0; }
  IOReturn r = IOHIDPostEvent(hid, type, IOGPoint{0,0}, &d, kNXEventDataVersion, 0, type == NX_MOUSEMOVED ? kIOHIDSetRelativeCursorPosition : 0); if (r) printf("err %x\n", r); spin(0.06); }
static CGEventSourceRef src;
static void post(CGEventType t, double x, double dx) { CGEventRef e = CGEventCreateMouseEvent(src, t, {x, 300}, kCGMouseButtonLeft);
  CGEventSetIntegerValueField(e, kCGEventSourceUserData, 77); CGEventSetDoubleValueField(e, kCGMouseEventDeltaX, dx); CGEventPost(kCGHIDEventTap, e); CFRelease(e); spin(0.06); printf("  posted -> cursor %.1f\n", cur().x); }
int main(int c, char** v) {
  setvbuf(stdout, 0, _IONBF, 0);
  if (c > 1) { CGAssociateMouseAndMouseCursorPosition(false); CFRunLoopRunInMode(kCFRunLoopDefaultMode, 100, false); return 0; }
  IOServiceOpen(IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching(kIOHIDSystemClass)), mach_task_self(), kIOHIDParamConnectType, &hid);
  tap = CGEventTapCreate(kCGHIDEventTap, kCGHeadInsertEventTap, kCGEventTapOptionDefault, kCGEventMaskForAllEvents, cb, nullptr);
  CFRunLoopAddSource(CFRunLoopGetCurrent(), CFMachPortCreateRunLoopSource(nullptr, tap, 0), kCFRunLoopCommonModes);
  src = CGEventSourceCreate(kCGEventSourceStateHIDSystemState); CGEventSourceSetLocalEventsSuppressionInterval(src, 0);
  for (int dis = 0; dis < 2; dis++) {
    printf("=== dissociated %d\n", dis); CGAssociateMouseAndMouseCursorPosition(!dis);
    CGWarpMouseCursorPosition({300, 300}); spin(0.4);
    hw(NX_MOUSEMOVED, 5); hw(NX_MOUSEMOVED, 5); hw(NX_MOUSEMOVED, 5);
    printf(" warp 320\n"); CGWarpMouseCursorPosition({320, 300}); spin(0.02); hw(NX_MOUSEMOVED, 5); hw(NX_MOUSEMOVED, 5);
    printf(" post 340\n"); post(kCGEventMouseMoved, 340, 20); hw(NX_MOUSEMOVED, 5); hw(NX_MOUSEMOVED, 5);
    post(kCGEventMouseMoved, 360, 20); hw(NX_MOUSEMOVED, 5);
    printf(" press\n"); hw(NX_LMOUSEDOWN, 0); hw(NX_MOUSEMOVED, 5); post(kCGEventLeftMouseDragged, 380, 20); hw(NX_MOUSEMOVED, 5); hw(NX_LMOUSEUP, 0);
    printf(" fractional post\n"); post(kCGEventMouseMoved, 380.4, 0.4);
    printf(" edge\n"); for (int i = 0; i < 3; i++) hw(NX_MOUSEMOVED, -300); hw(NX_MOUSEMOVED, 5);
    printf(" visible %d\n", CGCursorIsVisible());
  }
  CGAssociateMouseAndMouseCursorPosition(true); swallow = false; 
  CGWarpMouseCursorPosition({300, 300}); spin(0.3); log_ = false;
  pid_t p = fork(); if (!p) { execl(v[0], v[0], "hold", nullptr); _exit(1); }
  sleep(2); hw(NX_MOUSEMOVED, 5); hw(NX_MOUSEMOVED, 5); printf("other process dissociated: %.1f\n", cur().x);
  kill(p, SIGKILL); waitpid(p, nullptr, 0); sleep(1);
}
