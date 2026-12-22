#import <ApplicationServices/ApplicationServices.h>
#import <Foundation/Foundation.h>
#import <IOKit/IOKitLib.h>
#import <IOKit/hid/IOHIDKeys.h>
#import <IOKit/hidsystem/IOHIDLib.h>
#import <IOKit/hidsystem/IOHIDShared.h>
#include <signal.h>
#include <sys/wait.h>
#include <unistd.h>
#include <mach/mach_time.h>
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
extern "C" {
typedef struct __IOHIDUserDevice* IOHIDUserDeviceRef;
IOHIDUserDeviceRef IOHIDUserDeviceCreateWithProperties(CFAllocatorRef, CFDictionaryRef, IOOptionBits);
IOReturn IOHIDUserDeviceHandleReportWithTimeStamp(IOHIDUserDeviceRef, uint64_t, const uint8_t*, CFIndex);
}
static bool swallow = false; static int seen = 0; static double sdx = 0; static CGPoint lastLoc; static CGEventType lastType;
static CFMachPortRef tap;
static CGEventRef cb(CGEventTapProxy, CGEventType t, CGEventRef e, void*) {
  if (t == kCGEventTapDisabledByTimeout || t == kCGEventTapDisabledByUserInput) { printf("tap disabled %u\n", t); CGEventTapEnable(tap, true); return e; }
  if (CGEventGetIntegerValueField(e, kCGEventSourceUserData) == 77) return e;
  seen++; sdx += CGEventGetIntegerValueField(e, kCGMouseEventDeltaX); lastLoc = CGEventGetLocation(e); lastType = t;
  return swallow ? nullptr : e;
}
static CGPoint cur() { CGEventRef e = CGEventCreate(nullptr); CGPoint p = CGEventGetLocation(e); CFRelease(e); return p; }
static void spin(double s) { CFRunLoopRunInMode(kCFRunLoopDefaultMode, s, false); }
static io_connect_t hid;
static IOHIDUserDeviceRef dev;
static int mode;
static void move(int dx) {
  if (mode == 0) { NXEventData d{}; d.mouseMove.dx = dx; IOReturn r = IOHIDPostEvent(hid, NX_MOUSEMOVED, IOGPoint{0,0}, &d, kNXEventDataVersion, 0, kIOHIDSetRelativeCursorPosition); if (r) printf("IOHIDPostEvent %x\n", r); }
  else if (mode == 1) { uint8_t r[3] = {0, (uint8_t)(int8_t)dx, 0}; IOReturn k = IOHIDUserDeviceHandleReportWithTimeStamp(dev, mach_absolute_time(), r, 3); if (k) printf("report %x\n", k); }
  else { CGPoint p = cur(); p.x += dx; CGEventRef e = CGEventCreateMouseEvent(nullptr, kCGEventMouseMoved, p, kCGMouseButtonLeft); CGEventSetIntegerValueField(e, kCGMouseEventDeltaX, dx); CGEventPost(kCGHIDEventTap, e); CFRelease(e); }
}
static void trial(const char* name) {
  CGWarpMouseCursorPosition({300, 300}); spin(0.4); seen = 0; sdx = 0; CGPoint a = cur();
  for (int i = 0; i < 10; i++) { move(5); spin(0.02); }
  spin(0.3); CGPoint b = cur();
  printf("mode %d %-34s seen %d sumdx %.0f cursor %.1f -> %.1f lastloc %.1f type %u\n", mode, name, seen, sdx, a.x, b.x, lastLoc.x, lastType);
}
int main() {
  setvbuf(stdout, 0, _IONBF, 0);
  printf("AX %d listen %d post %d\n", AXIsProcessTrusted(), CGPreflightListenEventAccess(), CGPreflightPostEventAccess());
  io_service_t s = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching(kIOHIDSystemClass));
  printf("IOHIDSystem open %x\n", IOServiceOpen(s, mach_task_self(), kIOHIDParamConnectType, &hid));
  static const uint8_t desc[] = {0x05,1,0x09,2,0xa1,1,0x09,1,0xa1,0,0x05,9,0x19,1,0x29,3,0x15,0,0x25,1,0x95,3,0x75,1,0x81,2,0x95,1,0x75,5,0x81,3,0x05,1,0x09,0x30,0x09,0x31,0x15,0x81,0x25,0x7f,0x75,8,0x95,2,0x81,6,0xc0,0xc0};
  NSDictionary* props = @{@kIOHIDReportDescriptorKey: [NSData dataWithBytes:desc length:sizeof desc], @kIOHIDVendorIDKey: @0x1234, @kIOHIDProductIDKey: @0x5678, @kIOHIDProductKey: @"Probe mouse", @kIOHIDTransportKey: @"USB"};
  dev = IOHIDUserDeviceCreateWithProperties(nullptr, (__bridge CFDictionaryRef)props, 0);
  printf("virtual HID device %p\n", dev); spin(2);
  CGEventMask mask = CGEventMaskBit(kCGEventMouseMoved) | CGEventMaskBit(kCGEventLeftMouseDragged) | CGEventMaskBit(kCGEventLeftMouseDown);
  tap = CGEventTapCreate(kCGHIDEventTap, kCGHeadInsertEventTap, kCGEventTapOptionDefault, mask, cb, nullptr);
  printf("tap %p\n", tap);
  if (tap) { CFRunLoopAddSource(CFRunLoopGetCurrent(), CFMachPortCreateRunLoopSource(nullptr, tap, 0), kCFRunLoopCommonModes); }
  CGEventSourceSetLocalEventsSuppressionInterval(CGEventSourceCreate(kCGEventSourceStateCombinedSessionState), 0);
  for (mode = 0; mode < 3; mode++) {
    if (mode == 1 && !dev) continue;
    swallow = false; trial("pass through");
    swallow = true; trial("swallow");
    printf("dissociate %d\n", CGAssociateMouseAndMouseCursorPosition(false));
    swallow = false; trial("dissociated, pass");
    swallow = true; trial("dissociated, swallow");
    CGWarpMouseCursorPosition({400, 300}); move(5); spin(0.05); printf("  after warp to 400 and move: %.1f\n", cur().x);
    CGEventRef e = CGEventCreateMouseEvent(nullptr, kCGEventMouseMoved, {450, 300}, kCGMouseButtonLeft);
    CGEventSetIntegerValueField(e, kCGEventSourceUserData, 77); CGEventPost(kCGHIDEventTap, e); spin(0.1);
    printf("  after posting moved to 450: %.1f\n", cur().x);
    CGAssociateMouseAndMouseCursorPosition(true);
  }
  // Does a crash give the mouse back?
  mode = dev ? 1 : 0; swallow = false;
  pid_t c = fork();
  if (!c) { execl("./probe-hold", "probe-hold", nullptr); _exit(1); }
  sleep(2); trial("other process holds dissociated");
  kill(c, SIGKILL); waitpid(c, nullptr, 0); sleep(1); trial("after it was killed");
}
