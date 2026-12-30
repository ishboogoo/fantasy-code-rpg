'use strict';

// The window's close button, Quit and Return to title can all arrive during one
// decision. Only the first request asks and stops. A later Quit still waits for it.
function createShutdown({ active, mayStop, stop, home, quit, failed }) {
  let pending = false;
  let exiting = false;
  let approved = false;

  async function leave() {
    if (pending || approved) return;
    pending = true;
    try {
      if (!(await mayStop()) || approved) return;
      await stop();
      if (approved) return;
      if (exiting) {
        approved = true;
        quit();
      } else {
        home();
      }
    } catch (error) {
      failed(error);
    } finally {
      pending = false;
      exiting = false;
    }
  }

  function request(event) {
    if (approved) return true;
    if (!pending && !active()) {
      // No server or decision to wait for. Let the original native event finish.
      approved = true;
      return true;
    }
    event.preventDefault();
    exiting = true;
    void leave();
    return false;
  }

  return {
    request, leave,
    get closing() { return pending || approved; },
    // The OS may end the session without waiting for a question.
    endSession() { approved = true; },
  };
}

module.exports = { createShutdown };
