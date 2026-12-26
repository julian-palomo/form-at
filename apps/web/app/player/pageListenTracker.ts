import { noteFailedTry, putReport, sendOutbox } from "~/data/outbox";
import { isDevModeActive } from "~/utils/devMode";
import { type ListenTracker, createListenTracker } from "./listenTracker";
import { createListenStore } from "./openListens";

function pageStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    // Storage denied to this page.
    return null;
  }
}

/** The tracker of one page load, wired to this device's storage, clocks and outbox. */
export function createPageListenTracker(): ListenTracker {
  // A send reads the outbox, so it waits for the writes asked before it.
  let writes: Promise<void> = Promise.resolve();
  return createListenTracker({
    store: createListenStore(pageStorage()),
    tab: crypto.randomUUID(),
    now: () => ({ wall: Date.now(), steady: performance.now() }),
    put: (report) => {
      writes = writes.then(() => putReport(report));
    },
    send: () => {
      void writes.then(() => sendOutbox());
    },
    isDevMode: isDevModeActive,
    onError: () => void noteFailedTry(),
  });
}
