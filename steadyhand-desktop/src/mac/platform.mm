#include "../platform.h"

#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <Carbon/Carbon.h>

#include <QWidget>

namespace {
constexpr int kActions = 3;
constexpr UInt32 kKeys[kActions] = {kVK_ANSI_S, kVK_ANSI_C, kVK_ANSI_Q};
constexpr const char* kNames[kActions] = {"Control+Option+S", "Control+Option+C", "Control+Option+Q"};
}  // namespace

void platform::requestAccess(QWidget*) {
    // Adds SteadyHand to the list in System Settings and shows the system's own message.
    AXIsProcessTrustedWithOptions((__bridge CFDictionaryRef) @{(__bridge id)kAXTrustedCheckOptionPrompt : @YES});
}

std::string platform::accessHint() { return "Turn it on in Settings, under Accessibility."; }

bool platform::cursorPositionKnown() { return true; }

void platform::keepOnTop(QWidget* overlay) {
    NSWindow* window = ((__bridge NSView*)reinterpret_cast<void*>(overlay->winId())).window;
    window.level = NSScreenSaverWindowLevel;
    window.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary |
                                NSWindowCollectionBehaviorStationary | NSWindowCollectionBehaviorIgnoresCycle;
    window.hidesOnDeactivate = NO;
}

struct platform::Shortcuts::State {
    std::function<void(Action)> onAction;
    EventHandlerRef handler = nullptr;
    EventHotKeyRef keys[kActions]{};
};

platform::Shortcuts::Shortcuts(std::function<void(Action)> onAction) : state_(std::make_unique<State>()) {
    state_->onAction = std::move(onAction);
    const EventTypeSpec pressed{kEventClassKeyboard, kEventHotKeyPressed};
    InstallApplicationEventHandler(
        [](EventHandlerCallRef, EventRef event, void* state) -> OSStatus {
            EventHotKeyID id{};
            GetEventParameter(event, kEventParamDirectObject, typeEventHotKeyID, nullptr, sizeof id, nullptr, &id);
            static_cast<State*>(state)->onAction(Action(id.id));
            return noErr;
        },
        1, &pressed, state_.get(), &state_->handler);
    for (int a = 0; a < kActions; a++)
        RegisterEventHotKey(kKeys[a], controlKey | optionKey, EventHotKeyID{'Stdy', UInt32(a)}, GetApplicationEventTarget(), 0,
                            &state_->keys[a]);
}

platform::Shortcuts::~Shortcuts() {
    for (EventHotKeyRef key : state_->keys)
        if (key) UnregisterEventHotKey(key);
    if (state_->handler) RemoveEventHandler(state_->handler);
}

std::string platform::Shortcuts::name(Action action) const { return state_->keys[action] ? kNames[action] : ""; }
