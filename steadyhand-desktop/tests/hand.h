#pragma once

/** A mouse as the system sees it: below the event tap on Mac, a kernel device on Linux. */
namespace mouse {
void plugIn();
void move(int dx, int dy);
void left(bool down);
#ifdef __APPLE__
/** Presses a key with Control and Option, as a keyboard would. */
void shortcut(int keyCode);
#endif
}  // namespace mouse
