#pragma once
#include <windows.h>

#include <vector>

#include "../core/steady_pointer.h"

/** Child window that draws the last second of the hand's path and the steadied path. */
namespace trace_view {
HWND create(HWND parent, int id);
/** `scale` is the display scale, 1 at 96 DPI. An empty trail clears the view. */
void show(HWND view, std::vector<steady::TrailPoint> trail, double scale);
}  // namespace trace_view
