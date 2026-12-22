#include "dwell_ring.h"

#include <objidl.h>
// gdiplus.h expects these in the global namespace
#include <algorithm>
using std::max;
using std::min;
#include <gdiplus.h>

#include "theme.h"

DwellRing::DwellRing() {
    WNDCLASSW c{};
    c.lpfnWndProc = DefWindowProcW;
    c.hInstance = GetModuleHandleW(nullptr);
    c.lpszClassName = L"SteadyHandRing";
    RegisterClassW(&c);
    window_ = CreateWindowExW(WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
                              c.lpszClassName, L"", WS_POPUP, 0, 0, 0, 0, nullptr, nullptr, c.hInstance, nullptr);
}

void DwellRing::show(POINT centre, double progress) {
    if (progress <= 0) {
        if (visible_) ShowWindow(window_, SW_HIDE);
        visible_ = false;
        return;
    }
    const float scale = GetDpiForWindow(window_) / 96.f;
    const int size = int(56 * scale);

    Gdiplus::Bitmap bitmap(size, size, PixelFormat32bppPARGB);
    {
        Gdiplus::Graphics g(&bitmap);
        g.SetSmoothingMode(Gdiplus::SmoothingModeAntiAlias);
        const float inset = 6 * scale;
        const Gdiplus::RectF circle(inset, inset, size - 2 * inset, size - 2 * inset);
        // A dark band under the bright arc keeps it visible on any background.
        const Gdiplus::Pen band(Gdiplus::Color(210, 0x1c, 0x23, 0x29), 9 * scale);
        g.DrawEllipse(&band, circle);
        const COLORREF c = theme::kPrimary;
        const Gdiplus::Pen arc(Gdiplus::Color(GetRValue(c), GetGValue(c), GetBValue(c)), 5 * scale);
        g.DrawArc(&arc, circle, -90, float(360 * min(1.0, progress)));
    }

    HBITMAP image = nullptr;
    bitmap.GetHBITMAP(Gdiplus::Color(0, 0, 0, 0), &image);
    const HDC dc = CreateCompatibleDC(nullptr);
    const HGDIOBJ old = SelectObject(dc, image);
    POINT at{centre.x - size / 2, centre.y - size / 2}, from{0, 0};
    SIZE extent{size, size};
    BLENDFUNCTION blend{AC_SRC_OVER, 0, 255, AC_SRC_ALPHA};
    UpdateLayeredWindow(window_, nullptr, &at, &extent, dc, &from, 0, &blend, ULW_ALPHA);
    SelectObject(dc, old);
    DeleteDC(dc);
    DeleteObject(image);
    if (!visible_) {
        // Go back above menus and other always-on-top windows opened since last time.
        SetWindowPos(window_, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
        visible_ = true;
    }
}
