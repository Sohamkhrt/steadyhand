#include "trace_view.h"

#include <objidl.h>
// gdiplus.h expects these in the global namespace
#include <algorithm>
using std::max;
using std::min;
#include <gdiplus.h>

#include "theme.h"

namespace {

struct State {
    std::vector<steady::TrailPoint> trail;
    double scale = 1;
};

Gdiplus::Color toColor(COLORREF c) { return Gdiplus::Color(GetRValue(c), GetGValue(c), GetBValue(c)); }

void paint(HWND hwnd, HDC dc, const State& s) {
    RECT r;
    GetClientRect(hwnd, &r);
    // Draw off screen first to avoid flicker.
    Gdiplus::Bitmap buffer(r.right, r.bottom, PixelFormat32bppPARGB);
    {
        Gdiplus::Graphics g(&buffer);
        g.Clear(toColor(theme::kSurface));
        g.SetSmoothingMode(Gdiplus::SmoothingModeAntiAlias);
        if (s.trail.size() > 1) {
            // The steadied cursor stays in the middle and the path trails behind it.
            constexpr double kZoom = 0.6;
            const steady::Point centre = s.trail.back().steady;
            const auto line = [&](steady::Point steady::TrailPoint::*path, COLORREF color, double width) {
                std::vector<Gdiplus::PointF> points;
                points.reserve(s.trail.size());
                for (const auto& p : s.trail) {
                    points.emplace_back(Gdiplus::REAL(r.right / 2.0 + ((p.*path).x - centre.x) * kZoom),
                                        Gdiplus::REAL(r.bottom / 2.0 + ((p.*path).y - centre.y) * kZoom));
                }
                Gdiplus::Pen pen(toColor(color), Gdiplus::REAL(width * s.scale));
                pen.SetLineJoin(Gdiplus::LineJoinRound);
                pen.SetStartCap(Gdiplus::LineCapRound);
                pen.SetEndCap(Gdiplus::LineCapRound);
                g.DrawLines(&pen, points.data(), INT(points.size()));
            };
            line(&steady::TrailPoint::hand, theme::kRaw, 2);
            line(&steady::TrailPoint::steady, theme::kSteady, 4);
        }
    }
    Gdiplus::Graphics(dc).DrawImage(&buffer, 0, 0);
}

LRESULT CALLBACK proc(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
    auto* state = reinterpret_cast<State*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    switch (message) {
        case WM_NCCREATE:
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(new State));
            break;
        case WM_NCDESTROY:
            delete state;
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
            break;
        case WM_ERASEBKGND:
            return 1;
        case WM_PAINT: {
            PAINTSTRUCT ps;
            paint(hwnd, BeginPaint(hwnd, &ps), *state);
            EndPaint(hwnd, &ps);
            return 0;
        }
    }
    return DefWindowProcW(hwnd, message, w, l);
}

}  // namespace

HWND trace_view::create(HWND parent, int id) {
    WNDCLASSW c{};
    c.lpfnWndProc = proc;
    c.hInstance = GetModuleHandleW(nullptr);
    c.lpszClassName = L"SteadyHandTrace";
    RegisterClassW(&c);
    return CreateWindowW(c.lpszClassName, L"", WS_CHILD | WS_VISIBLE, 0, 0, 0, 0, parent,
                         reinterpret_cast<HMENU>(INT_PTR(id)), c.hInstance, nullptr);
}

void trace_view::show(HWND view, std::vector<steady::TrailPoint> trail, double scale) {
    auto* state = reinterpret_cast<State*>(GetWindowLongPtrW(view, GWLP_USERDATA));
    if (trail.empty() && state->trail.empty()) return;
    state->trail = std::move(trail);
    state->scale = scale;
    InvalidateRect(view, nullptr, FALSE);
}
