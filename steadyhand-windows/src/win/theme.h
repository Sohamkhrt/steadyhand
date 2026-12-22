#pragma once
#include <windows.h>

/** The same colours as the SteadyHand web app and extension (tokens.css). */
namespace theme {
constexpr COLORREF kBackground = RGB(0x1c, 0x23, 0x29);
constexpr COLORREF kSurface = RGB(0x27, 0x30, 0x38);
constexpr COLORREF kInk = RGB(0xee, 0xf2, 0xf4);
constexpr COLORREF kMuted = RGB(0xa3, 0xb1, 0xbb);
constexpr COLORREF kControl = RGB(0x35, 0x41, 0x4a);
constexpr COLORREF kControlHover = RGB(0x42, 0x50, 0x5b);
constexpr COLORREF kTrack = RGB(0x56, 0x65, 0x6f);
constexpr COLORREF kPrimary = RGB(0x45, 0xe0, 0xc4);
constexpr COLORREF kPrimaryHover = RGB(0x74, 0xec, 0xd6);
constexpr COLORREF kOnPrimary = RGB(0x08, 0x23, 0x1f);
constexpr COLORREF kRaw = RGB(0xff, 0x9d, 0x42);
constexpr COLORREF kOnRaw = RGB(0x2b, 0x16, 0x00);
constexpr COLORREF kSteady = kPrimary;
}  // namespace theme
