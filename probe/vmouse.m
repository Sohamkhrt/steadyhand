#import <Foundation/Foundation.h>
#import <IOKit/IOKitLib.h>
#import <IOKit/hid/IOHIDKeys.h>
#include <mach/mach_time.h>
#include <unistd.h>
typedef struct __IOHIDUserDevice* IOHIDUserDeviceRef;
IOHIDUserDeviceRef IOHIDUserDeviceCreateWithProperties(CFAllocatorRef, CFDictionaryRef, IOOptionBits);
IOReturn IOHIDUserDeviceHandleReportWithTimeStamp(IOHIDUserDeviceRef, uint64_t, const uint8_t*, CFIndex);
__attribute__((constructor)) static void go(void) {
  unsetenv("DYLD_INSERT_LIBRARIES");
  static const uint8_t desc[] = {0x05,1,0x09,2,0xa1,1,0x09,1,0xa1,0,0x05,9,0x19,1,0x29,3,0x15,0,0x25,1,0x95,3,0x75,1,0x81,2,0x95,1,0x75,5,0x81,3,0x05,1,0x09,0x30,0x09,0x31,0x15,0x81,0x25,0x7f,0x75,8,0x95,2,0x81,6,0xc0,0xc0};
  NSDictionary* props = @{@kIOHIDReportDescriptorKey: [NSData dataWithBytes:desc length:sizeof desc], @kIOHIDVendorIDKey: @0x1234, @kIOHIDProductIDKey: @0x5678, @kIOHIDProductKey: @"Test mouse", @kIOHIDTransportKey: @"USB"};
  IOHIDUserDeviceRef d = IOHIDUserDeviceCreateWithProperties(NULL, (__bridge CFDictionaryRef)props, 0);
  fprintf(stderr, "VMOUSE in %s pid %d uid %d device %p\n", getprogname(), getpid(), getuid(), d);
  if (!d) _exit(3);
  int b, x, y;
  while (scanf("%d %d %d", &b, &x, &y) == 3) { uint8_t r[3] = {b, x, y}; IOReturn k = IOHIDUserDeviceHandleReportWithTimeStamp(d, mach_absolute_time(), r, 3); if (k) fprintf(stderr, "report %x\n", k); }
  _exit(0);
}
