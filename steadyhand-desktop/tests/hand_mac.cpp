#include "hand.h"

#include <IOKit/IOKitLib.h>
#include <IOKit/hidsystem/IOHIDLib.h>
#include <IOKit/hidsystem/IOHIDShared.h>

#include <cstdio>
#include <cstdlib>

#include <unistd.h>
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

namespace {
io_connect_t connection = 0;

void post(UInt32 type, const NXEventData& data, IOOptionBits options, IOOptionBits flags = 0) {
    const kern_return_t error = IOHIDPostEvent(connection, type, IOGPoint{0, 0}, &data, kNXEventDataVersion, flags, options);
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

void mouse::shortcut(int keyCode) {
    constexpr int kControlKey = 59, kOptionKey = 58;
    constexpr IOOptionBits kControl = NX_CONTROLMASK | NX_DEVICELCTLKEYMASK, kOption = NX_ALTERNATEMASK | NX_DEVICELALTKEYMASK;
    const auto key = [](UInt32 type, int code, IOOptionBits flags) {
        NXEventData data{};
        data.key.keyCode = UInt16(code);
        post(type, data, kIOHIDSetGlobalEventFlags, flags);
        usleep(50'000);
    };
    key(NX_FLAGSCHANGED, kControlKey, kControl);
    key(NX_FLAGSCHANGED, kOptionKey, kControl | kOption);
    key(NX_KEYDOWN, keyCode, kControl | kOption);
    key(NX_KEYUP, keyCode, kControl | kOption);
    key(NX_FLAGSCHANGED, kOptionKey, kControl);
    key(NX_FLAGSCHANGED, kControlKey, 0);
}
