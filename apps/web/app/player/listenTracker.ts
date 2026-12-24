import type { ListenReport } from "@form-at/data/intake";
import { type ListenClock, type Moment, createListenClock } from "./listenClock";
import {
  CONTINUE_WITHIN_MS,
  type ListenStore,
  type OpenListen,
  continuedListen,
  listenFor,
} from "./openListens";

// Follows the set that is playing and writes what was listened as reports: the
// listen's id, its whole state and its total so far. It is told what the audio
// element does and decides nothing about playback. Every function catches: a
// failure here is counted and must never reach the player.

/** A listen is written from this many seconds, as the way of today stores from 3. */
const WRITTEN_FROM_SECONDS = 3;
/** While a set plays, a report is written every this many seconds listened. */
const WRITE_EVERY_SECONDS = 10;
/** While a set plays, the outbox is sent at most this often. */
const SEND_EVERY_MS = 30_000;
/** The server refuses a longer listen. */
const MAX_LISTEN_SECONDS = 24 * 60 * 60;

type TrackedSet = { id: string; title: string; artist: string };

type Deps = {
  store: ListenStore;
  /** This page's id, new on each load. */
  tab: string;
  now: () => Moment;
  /** Keeps a report until the server has it. */
  put: (report: ListenReport) => void;
  /** Sends what is kept. */
  send: () => void;
  isDevMode: () => boolean;
  onError: () => void;
};

type Active = {
  set: TrackedSet;
  listen: OpenListen;
  clock: ListenClock;
  /** What the listen had when this page took it. */
  base: number;
  isSaved: boolean;
  running: boolean;
  lastPosition: number;
  /** The last moment the position moved forward. */
  lastAdvanceWall: number;
  /** Since when nothing has played: the last step forward, or the play after it. */
  idleFrom: number;
  lastPutTotal: number;
  lastPutPosition: number | null;
  lastSendWall: number | null;
};

export type ListenTracker = {
  /** The listen a set would belong to if it played now. */
  idFor: (setId: string) => string;
  /** The set starts or resumes. Returns its listen's id. */
  play: (set: TrackedSet, position: number, isSaved: boolean) => string;
  /** The position a set has reached. Returns its listen's id, or null when it isn't followed. */
  time: (setId: string, position: number) => string | null;
  seeking: (setId: string, position: number) => void;
  /** The set paused or ended. */
  stop: (setId: string, position: number) => void;
  /** The page is being hidden: write and send what there is. */
  flush: (setId: string | undefined, position: number) => void;
  /** The page is going away: as `flush`, and another page may continue the listen. */
  release: (setId: string | undefined, position: number) => void;
};

export function createListenTracker(deps: Deps): ListenTracker {
  let active: Active | null = null;
  // A listen named before its set played, so the name holds once it does.
  const pending = new Map<string, OpenListen>();
  // What a set is called when the storage fails.
  const fallbackIds = new Map<string, string>();

  const fallbackId = (setId: string) => {
    const id = fallbackIds.get(setId) ?? crypto.randomUUID();
    fallbackIds.set(setId, id);
    return id;
  };

  const pick = (setId: string, wall: number): OpenListen => {
    const stored = continuedListen(deps.store.read(setId), wall, deps.tab);
    if (stored) return stored;
    const waiting = pending.get(setId);
    if (waiting && wall - waiting.startedAt < CONTINUE_WITHIN_MS) {
      return { ...waiting, startedAt: wall, lastListenedAt: wall };
    }
    const fresh = listenFor(deps.store, setId, wall, deps.tab);
    pending.set(setId, fresh);
    return fresh;
  };

  const total = (a: Active) => Math.min(Math.floor(a.base + a.clock.seconds()), MAX_LISTEN_SECONDS);

  /** Whether another page has continued this listen since this one last wrote it. */
  const takenByAnotherPage = (a: Active): boolean => {
    const stored = deps.store.read(a.set.id);
    return stored?.id === a.listen.id && stored.tab !== deps.tab;
  };

  /**
   * A set that plays on here after another page took its listen: what it
   * plays from now on, and what it played and had not reported, is a listen
   * of its own.
   */
  const ownListen = (a: Active, position: number): Active => {
    const now = deps.now();
    const unreported = Math.max(0, total(a) - Math.max(a.lastPutTotal, 0));
    const clock = createListenClock();
    clock.play(position, now);
    const listen: OpenListen = {
      id: crypto.randomUUID(),
      tab: deps.tab,
      playing: true,
      startedAt: now.wall - unreported * 1000,
      lastListenedAt: now.wall,
      heldAt: now.wall,
      listenedSeconds: unreported,
      seq: 0,
    };
    return {
      ...a,
      listen,
      clock,
      base: unreported,
      running: true,
      lastPutTotal: -1,
      lastPutPosition: null,
      lastSendWall: null,
    };
  };

  /**
   * Stores the listen's state, and keeps a report of it when something new
   * played. Nothing is written over a listen that another page has continued
   * since: that page holds its newer total.
   */
  const write = (a: Active, playing: boolean): boolean => {
    if (takenByAnotherPage(a)) return false;
    const seconds = total(a);
    const position = Math.floor(a.lastPosition);
    const isNew =
      seconds !== a.lastPutTotal || (a.lastPutPosition !== null && position !== a.lastPutPosition);
    const reports = seconds >= WRITTEN_FROM_SECONDS && isNew && !deps.isDevMode();
    a.listen = {
      ...a.listen,
      tab: deps.tab,
      playing,
      lastListenedAt: a.lastAdvanceWall,
      heldAt: deps.now().wall,
      listenedSeconds: seconds,
      seq: a.listen.seq + (reports ? 1 : 0),
    };
    deps.store.write(a.set.id, a.listen);
    if (!reports) return false;
    a.lastPutTotal = seconds;
    a.lastPutPosition = position;
    deps.put({
      kind: "listen",
      id: a.listen.id,
      happenedAt: a.listen.startedAt,
      lastListenedAt: a.lastAdvanceWall,
      setId: a.set.id,
      setTitle: a.set.title,
      setArtist: a.set.artist,
      listenedSeconds: seconds,
      endPosition: position,
      isSaved: a.isSaved,
      seq: a.listen.seq,
    });
    return true;
  };

  const send = (a: Active, wall: number) => {
    if (deps.isDevMode()) return;
    a.lastSendWall = wall;
    deps.send();
  };

  /** Ends following a set, at the last position it reported. */
  const close = (a: Active) => {
    const now = deps.now();
    if (a.running) a.clock.stop(a.lastPosition, now);
    a.running = false;
    write(a, false);
    send(a, now.wall);
    if (active === a) active = null;
  };

  const start = (set: TrackedSet, position: number, isSaved: boolean): string => {
    const now = deps.now();
    if (active && active.set.id !== set.id) close(active);
    const listen = pick(set.id, now.wall);
    if (active && active.listen.id !== listen.id) close(active);
    // Another page continued this listen since it stopped here: go on from
    // what that page reached, not from what this one last knew.
    if (active && listen.tab !== deps.tab) active = null;
    if (!active) {
      active = {
        set,
        listen,
        clock: createListenClock(),
        base: listen.listenedSeconds,
        isSaved,
        running: false,
        lastPosition: position,
        // The 5 minutes run from the last moment it played, not from this play.
        lastAdvanceWall: listen.lastListenedAt,
        idleFrom: now.wall,
        lastPutTotal: listen.seq > 0 ? listen.listenedSeconds : -1,
        lastPutPosition: null,
        lastSendWall: null,
      };
    }
    const a = active;
    a.isSaved = a.isSaved || isSaved;
    a.clock.play(position, now);
    a.running = true;
    a.lastPosition = position;
    // A play within the 5 minutes continues the listen, however long the set
    // then takes to start.
    a.idleFrom = now.wall;
    // Said at once, so another page playing the same set starts its own listen.
    a.listen = { ...a.listen, tab: deps.tab, playing: true, heldAt: now.wall };
    deps.store.write(set.id, a.listen);
    pending.delete(set.id);
    return a.listen.id;
  };

  /** Takes in a new position. Returns the listen it now belongs to. */
  const advance = (a: Active, position: number): string => {
    const now = deps.now();
    if (!Number.isFinite(position)) return a.listen.id;
    if (position > a.lastPosition) {
      // Time that passed with nothing playing since the position last moved.
      const idleMs = now.wall - a.idleFrom - (position - a.lastPosition) * 1000;
      if (idleMs >= CONTINUE_WITHIN_MS) {
        close(a);
        return start(a.set, position, a.isSaved);
      }
      // A set that moves is playing, whatever was said: count from here.
      if (a.running) a.clock.time(position, now);
      else a.clock.play(position, now);
      a.running = true;
      a.lastPosition = position;
      a.lastAdvanceWall = now.wall;
      a.idleFrom = now.wall;
    } else if (a.running) {
      a.clock.time(position, now);
      a.lastPosition = position;
    }
    return a.listen.id;
  };

  const guarded = <T>(fallback: () => T, run: () => T): T => {
    try {
      return run();
    } catch {
      deps.onError();
      return fallback();
    }
  };

  return {
    idFor: (setId) =>
      guarded(
        () => fallbackId(setId),
        () => fallbackIds.get(setId) ?? pick(setId, deps.now().wall).id,
      ),

    play: (set, position, isSaved) =>
      guarded(
        () => {
          active = null;
          return fallbackId(set.id);
        },
        () => (fallbackIds.has(set.id) ? fallbackId(set.id) : start(set, position, isSaved)),
      ),

    time: (setId, position) =>
      guarded(
        () => null,
        () => {
          const a = active;
          if (!a) return null;
          if (a.set.id !== setId) {
            close(a);
            return null;
          }
          let id = advance(a, position);
          if (active?.running && takenByAnotherPage(active)) {
            active = ownListen(active, position);
            id = active.listen.id;
          }
          const now = active;
          if (!now) return id;
          const seconds = total(now);
          const due =
            seconds >= WRITTEN_FROM_SECONDS &&
            (now.lastPutTotal < 0 || seconds - now.lastPutTotal >= WRITE_EVERY_SECONDS);
          if (due && write(now, true)) {
            const wall = deps.now().wall;
            if (now.lastSendWall === null || wall - now.lastSendWall >= SEND_EVERY_MS) {
              send(now, wall);
            }
          }
          return id;
        },
      ),

    seeking: (setId, position) =>
      guarded(
        () => undefined,
        () => {
          if (active?.set.id !== setId || !Number.isFinite(position)) return;
          active.clock.seek(position, deps.now());
          active.lastPosition = position;
        },
      ),

    stop: (setId, position) =>
      guarded(
        () => undefined,
        () => {
          const a = active;
          if (a?.set.id !== setId) return;
          const now = deps.now();
          if (a.running && Number.isFinite(position)) {
            a.clock.stop(position, now);
            if (position > a.lastPosition) {
              a.lastPosition = position;
              a.lastAdvanceWall = now.wall;
            }
          }
          a.running = false;
          write(a, false);
          send(a, now.wall);
        },
      ),

    flush: (setId, position) =>
      guarded(
        () => undefined,
        () => {
          const a = active;
          if (!a) return;
          if (a.set.id !== setId) {
            close(a);
            return;
          }
          if (a.running) advance(a, position);
          const now = active;
          if (!now) return;
          write(now, now.running);
          send(now, deps.now().wall);
        },
      ),

    release: (setId, position) =>
      guarded(
        () => undefined,
        () => {
          const a = active;
          if (!a) return;
          if (a.set.id !== setId) {
            close(a);
            return;
          }
          if (a.running) advance(a, position);
          const now = active;
          if (!now) return;
          write(now, false);
          send(now, deps.now().wall);
        },
      ),
  };
}
