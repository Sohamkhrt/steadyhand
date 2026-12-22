#pragma once
#include <windows.h>

/** The ring that fills around the pointer before an auto-click. Clicks pass through it. */
class DwellRing {
public:
    DwellRing();
    ~DwellRing() { DestroyWindow(window_); }
    DwellRing(const DwellRing&) = delete;
    DwellRing& operator=(const DwellRing&) = delete;

    /** `progress` runs from 0 (hidden) to 1 (full). */
    void show(POINT centre, double progress);

private:
    HWND window_;
    bool visible_ = false;
};
