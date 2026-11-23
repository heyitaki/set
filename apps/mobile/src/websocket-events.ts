// partysocket extends EventTarget, which Hermes may lack; this only fills it in when missing.
import "partysocket/event-target-polyfill";

// partysocket re-dispatches every socket message as `new MessageEvent(type, init)` on React
// Native, and Hermes has no MessageEvent; without this the first room message throws.
if (typeof globalThis.MessageEvent !== "function") {
  class MessageEventPolyfill<T> extends Event {
    readonly data: T;
    constructor(type: string, init?: { data?: T }) {
      super(type);
      this.data = init?.data as T;
    }
  }
  globalThis.MessageEvent = MessageEventPolyfill as unknown as typeof MessageEvent;
}
