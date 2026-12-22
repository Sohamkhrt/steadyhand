#include "hand.h"

#include <fcntl.h>
#include <linux/uinput.h>
#include <unistd.h>

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <initializer_list>

namespace {
int fd = -1;

void send(int type, int code, int value) {
    input_event e{};
    e.type = __u16(type);
    e.code = __u16(code);
    e.value = value;
    if (write(fd, &e, sizeof e) < 0) std::perror("write");
}
}  // namespace

void mouse::plugIn() {
    fd = open("/dev/uinput", O_WRONLY);
    if (fd < 0) {
        std::perror("/dev/uinput");
        std::exit(2);
    }
    ioctl(fd, UI_SET_EVBIT, EV_KEY);
    ioctl(fd, UI_SET_EVBIT, EV_REL);
    for (int b : {BTN_LEFT, BTN_RIGHT, BTN_MIDDLE}) ioctl(fd, UI_SET_KEYBIT, b);
    for (int a : {REL_X, REL_Y, REL_WHEEL}) ioctl(fd, UI_SET_RELBIT, a);
    uinput_setup setup{};
    setup.id.bustype = BUS_USB;
    std::strcpy(setup.name, "Test mouse");
    ioctl(fd, UI_DEV_SETUP, &setup);
    ioctl(fd, UI_DEV_CREATE);
}

void mouse::move(int dx, int dy) {
    if (dx) send(EV_REL, REL_X, dx);
    if (dy) send(EV_REL, REL_Y, dy);
    send(EV_SYN, SYN_REPORT, 0);
}

void mouse::left(bool down) {
    send(EV_KEY, BTN_LEFT, down);
    send(EV_SYN, SYN_REPORT, 0);
}
