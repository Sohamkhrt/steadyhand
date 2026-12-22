#pragma once
#include <functional>
#include <memory>
#include <string>

class QWidget;

/** The few things besides the pointer that each system does its own way. */
namespace platform {

/** Asks the user to let SteadyHand control the mouse. */
void requestAccess(QWidget* parent);
/** What to tell the user before they are asked. */
std::string accessHint();

/** False on Wayland, which does not tell programs where the cursor is. */
bool cursorPositionKnown();

/** Keeps a small overlay window above everything, on every desktop. */
void keepOnTop(QWidget* overlay);

/** System-wide keyboard shortcuts, for as long as this object lives. */
class Shortcuts {
public:
    enum Action { Toggle, AutoClick, Quit };
    explicit Shortcuts(std::function<void(Action)> onAction);
    ~Shortcuts();
    /** For example "Ctrl+Alt+S", or empty if the system did not allow it. */
    std::string name(Action action) const;

private:
    struct State;
    std::unique_ptr<State> state_;
};

}  // namespace platform
