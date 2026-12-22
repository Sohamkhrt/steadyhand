#include "hand.h"

#include <IOKit/IOKitLib.h>
#include <IOKit/hidsystem/IOHIDLib.h>
#include <IOKit/hidsystem/IOHIDShared.h>

#include <cstdio>
#include <cstdlib>
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

namespace {
io_connect_t connection = 0;

void post(UInt32 type, const NXEventData& data, IOOptionBits options) {
    const kern_return_t error = IOHIDPostEvent(connection, type, IOGPoint{0, 0}, &data, kNXEventDataVersion, 0, options);
    if (error) std::printf("IOHIDPostEvent failed: %x\n", error);
}
}  // namespace

void mouse::plugIn() {
    const io_service_t system = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching(kIOHIDSystemClass));
    if (IOServiceOpen(system, mach_task_self(), kIOHIDParamConnectType, &connection)) std::exit(2);
}

void mouse::move(int dx, int dy) {
    NXEventData data{};
    data.mouseMove.dx = dx;
    data.mouseMove.dy = dy;
    post(NX_MOUSEMOVED, data, kIOHIDSetRelativeCursorPosition);
}

void mouse::left(bool down) {
    NXEventData data{};
    data.mouse.click = 1;
    data.mouse.pressure = down ? 255 : 0;
    post(down ? NX_LMOUSEDOWN : NX_LMOUSEUP, data, 0);
}
