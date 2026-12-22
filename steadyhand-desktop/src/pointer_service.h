#pragma once
#include <memory>
#include <mutex>

#include "session.h"

struct PointerStatus : SessionStatus {
    enum class State {
        Ready,
        /** The system has not allowed SteadyHand to control the mouse yet. */
        NeedsAccess,
        /** Linux only: there is no mouse that SteadyHand can steady. */
        NoMouse,
        /** The system refused for another reason. */
        Failed,
    };
    State state = State::Ready;
};

/**
 * Steadies the system cursor on its own thread, so a busy window never delays the mouse.
 * Each system has its own implementation: src/linux and src/mac. In both, the system takes
 * the mouse back by itself if this process ends for any reason.
 */
class PointerService {
public:
    PointerService();
    ~PointerService();
    PointerService(const PointerService&) = delete;
    PointerService& operator=(const PointerService&) = delete;

    void apply(const PointerSettings& settings);
    PointerStatus status();

private:
    class Worker;
    std::unique_ptr<Worker> worker_;
};
