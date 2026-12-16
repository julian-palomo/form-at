import { vi } from "vitest";

// jsdom has no IntersectionObserver. Stub it with this and call `report` to
// say the observed element has come into view (true) or left it (false).
// Unstub with vi.unstubAllGlobals().
export function stubIntersectionObserver() {
  let callback: IntersectionObserverCallback | null = null;
  class FakeObserver {
    constructor(cb: IntersectionObserverCallback) {
      callback = cb;
    }
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  return {
    report(isIntersecting: boolean) {
      callback?.([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
    },
  };
}
