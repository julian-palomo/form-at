// Which listen a set continues. Playing a set again within 5 minutes of the
// last moment it played goes on with the same listen, also after the app was
// closed; later it is a new one. Kept in `localStorage` because the choice has
// to be made at the moment of `play`, with no waiting.

export type OpenListen = {
  id: string;
  /** The page that last wrote it. */
  tab: string;
  /** Whether that page was playing it when it wrote this. */
  playing: boolean;
  /** When the listen started, on this device's clock. */
  startedAt: number;
  /** The last moment it played. */
  lastListenedAt: number;
  /** The last moment that page wrote it. */
  heldAt: number;
  listenedSeconds: number;
  /** The number of the last report written for it. */
  seq: number;
};

/** A set played again within this of the last moment it played continues its listen. */
export const CONTINUE_WITHIN_MS = 5 * 60_000;
/** A listen another page wrote this recently, as playing, is being played there. */
const HELD_BY_ANOTHER_PAGE_MS = 15_000;
const KEY = "open-listens-v1";

export type ListenStore = {
  read: (setId: string) => OpenListen | null;
  write: (setId: string, listen: OpenListen) => void;
};

const isOpenListen = (value: unknown): value is OpenListen => {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.tab === "string" &&
    typeof v.playing === "boolean" &&
    typeof v.startedAt === "number" &&
    typeof v.lastListenedAt === "number" &&
    typeof v.heldAt === "number" &&
    typeof v.listenedSeconds === "number" &&
    typeof v.seq === "number"
  );
};

/**
 * The open listens, by set id. With no storage, or one that fails, it keeps
 * them in memory: closing the app then starts a new listen.
 */
export function createListenStore(storage: Storage | null): ListenStore {
  let memory: Record<string, OpenListen> = {};
  // Once a write fails, what the storage holds is older than the memory.
  let isStorageBehind = false;

  const readAll = (): Record<string, OpenListen> => {
    if (isStorageBehind) return memory;
    try {
      const raw = storage?.getItem(KEY);
      if (!raw) return memory;
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== "object" || parsed === null) return memory;
      return Object.fromEntries(Object.entries(parsed).filter(([, value]) => isOpenListen(value)));
    } catch {
      return memory;
    }
  };

  return {
    read: (setId) => readAll()[setId] ?? null,
    write: (setId, listen) => {
      const kept = Object.entries({ ...readAll(), [setId]: listen }).filter(
        ([, other]) => listen.lastListenedAt - other.lastListenedAt < CONTINUE_WITHIN_MS,
      );
      memory = Object.fromEntries(kept);
      try {
        storage?.setItem(KEY, JSON.stringify(memory));
        isStorageBehind = false;
      } catch {
        isStorageBehind = true;
        // Storage full or denied: memory holds them for this page.
      }
    },
  };
}

/** The stored listen of a set when this page may continue it, or null. */
export function continuedListen(
  stored: OpenListen | null,
  now: number,
  tab: string,
): OpenListen | null {
  if (!stored) return null;
  if (now - stored.lastListenedAt >= CONTINUE_WITHIN_MS) return null;
  const isHeld = stored.playing && now - stored.heldAt < HELD_BY_ANOTHER_PAGE_MS;
  if (isHeld && stored.tab !== tab) return null;
  return stored;
}

/** The listen a set played now belongs to: the stored one, or a new one, not yet written. */
export function listenFor(store: ListenStore, setId: string, now: number, tab: string): OpenListen {
  return (
    continuedListen(store.read(setId), now, tab) ?? {
      id: crypto.randomUUID(),
      tab,
      playing: false,
      startedAt: now,
      lastListenedAt: now,
      heldAt: now,
      listenedSeconds: 0,
      seq: 0,
    }
  );
}
