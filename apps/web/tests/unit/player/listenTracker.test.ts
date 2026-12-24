import type { ListenReport } from "@form-at/data/intake";
import { beforeEach, describe, expect, it } from "vitest";
import { createListenTracker } from "~/player/listenTracker";
import { createListenStore } from "~/player/openListens";

const MINUTE = 60;
const T0 = 1_700_000_000_000;
const SET_A = { id: "set-a", title: "Form:at 004", artist: "hubey" };
const SET_B = { id: "set-b", title: "Form:at 004", artist: "Dzeko" };

function fakeStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  } as unknown as Storage;
}

let storage: Storage;
let seconds: number;
let reports: ListenReport[];
let sends: number;
let devMode: boolean;
let errors: number;

beforeEach(() => {
  storage = fakeStorage();
  seconds = 0;
  reports = [];
  sends = 0;
  devMode = false;
  errors = 0;
});

/** A page: its own tracker over the shared storage and the shared clock. */
const page = (tab: string, store = createListenStore(storage)) =>
  createListenTracker({
    store,
    tab,
    now: () => ({ wall: T0 + seconds * 1000, steady: seconds * 1000 }),
    put: (report) => {
      reports.push(report);
    },
    send: () => {
      sends += 1;
    },
    isDevMode: () => devMode,
    onError: () => {
      errors += 1;
    },
  });

/** Plays `set` from `from` for `length` seconds, a `timeupdate` each second. */
function playFor(
  tracker: ReturnType<typeof page>,
  set: typeof SET_A,
  from: number,
  length: number,
): string {
  const id = tracker.play(set, from, false);
  for (let step = 1; step <= length; step += 1) {
    seconds += 1;
    tracker.time(set.id, from + step);
  }
  return id;
}

const last = () => reports[reports.length - 1];

describe("createListenTracker, what it writes", () => {
  it("writes nothing under 3 seconds, then a report with the listen's whole state", () => {
    const tracker = page("tab-1");
    const id = tracker.play(SET_A, 100, true);
    seconds += 2;
    tracker.time("set-a", 102);
    expect(reports).toEqual([]);
    seconds += 1;
    tracker.time("set-a", 103);
    expect(reports).toEqual([
      {
        kind: "listen",
        id,
        happenedAt: T0,
        lastListenedAt: T0 + 3000,
        setId: "set-a",
        setTitle: "Form:at 004",
        setArtist: "hubey",
        listenedSeconds: 3,
        endPosition: 103,
        isSaved: true,
        seq: 1,
      },
    ]);
    expect(sends).toBe(1);
  });

  it("writes again every 10 seconds of playing, and sends every 30", () => {
    const tracker = page("tab-1");
    playFor(tracker, SET_A, 0, 65);
    expect(reports.map((r) => r.listenedSeconds)).toEqual([3, 13, 23, 33, 43, 53, 63]);
    expect(reports.map((r) => r.seq)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(sends).toBe(3);
  });

  it("writes and sends on a stop, up to the position it stopped at", () => {
    const tracker = page("tab-1");
    playFor(tracker, SET_A, 0, 7);
    seconds += 0.5;
    tracker.stop("set-a", 7.5);
    expect(last()).toMatchObject({ listenedSeconds: 7, endPosition: 7, seq: 2 });
    expect(sends).toBe(2);
  });

  it("writes nothing new when nothing played since the last report", () => {
    const tracker = page("tab-1");
    playFor(tracker, SET_A, 0, 5);
    tracker.stop("set-a", 5);
    tracker.flush("set-a", 5);
    tracker.flush("set-a", 5);
    expect(reports.map((r) => r.listenedSeconds)).toEqual([3, 5]);
  });

  it("counts only what played across a seek, a stall and a pause", () => {
    const tracker = page("tab-1");
    playFor(tracker, SET_A, 0, 10);
    tracker.seeking("set-a", 1000);
    playFor(tracker, SET_A, 1000, 0);
    seconds += 5;
    tracker.time("set-a", 1005);
    seconds += 120;
    tracker.time("set-a", 1005);
    tracker.stop("set-a", 1005);
    seconds += 60;
    playFor(tracker, SET_A, 1005, 5);
    tracker.stop("set-a", 1010);
    expect(last()).toMatchObject({ listenedSeconds: 20, endPosition: 1010 });
  });

  it("goes on counting a set that plays on after a stop it was told of by mistake", () => {
    const tracker = page("tab-1");
    playFor(tracker, SET_A, 0, 5);
    tracker.stop("set-a", 5);
    for (let step = 6; step <= 20; step += 1) {
      seconds += 1;
      tracker.time("set-a", step);
    }
    tracker.flush("set-a", 20);
    expect(last().listenedSeconds).toBe(19);
  });

  it("reads the position on a flush, for a hidden page that got no timeupdate", () => {
    const tracker = page("tab-1");
    playFor(tracker, SET_A, 0, 5);
    seconds += 90;
    tracker.flush("set-a", 95);
    expect(last()).toMatchObject({ listenedSeconds: 95, endPosition: 95 });
  });

  it("writes nothing to the outbox in dev mode, and still names the listen", () => {
    devMode = true;
    const tracker = page("tab-1");
    const id = playFor(tracker, SET_A, 0, 30);
    tracker.stop("set-a", 30);
    expect(reports).toEqual([]);
    expect(sends).toBe(0);
    expect(tracker.idFor("set-a")).toBe(id);
  });

  it("stops at 24 hours", () => {
    const tracker = page("tab-1");
    tracker.play(SET_A, 0, false);
    seconds += 90_000;
    tracker.flush("set-a", 90_000);
    expect(last().listenedSeconds).toBe(86_400);
  });
});

describe("createListenTracker, which listen", () => {
  it("names the same listen before and after play, and across a pause", () => {
    const tracker = page("tab-1");
    const before = tracker.idFor("set-a");
    const id = playFor(tracker, SET_A, 0, 10);
    tracker.stop("set-a", 10);
    seconds += 2 * MINUTE;
    expect(id).toBe(before);
    expect(tracker.idFor("set-a")).toBe(id);
    expect(playFor(tracker, SET_A, 10, 5)).toBe(id);
    tracker.stop("set-a", 15);
    expect(last()).toMatchObject({ id, listenedSeconds: 15 });
  });

  it("starts a new listen after a pause of over 5 minutes with the app open", () => {
    const tracker = page("tab-1");
    const first = playFor(tracker, SET_A, 0, 10);
    tracker.stop("set-a", 10);
    seconds += 6 * MINUTE;
    const second = playFor(tracker, SET_A, 10, 5);
    expect(second).not.toBe(first);
    expect(last()).toMatchObject({ id: second, listenedSeconds: 3, seq: 1 });
    expect(last().happenedAt).toBe(T0 + (10 + 6 * MINUTE) * 1000);
  });

  // A closed app loses what it listened since its last write: up to 10 seconds.
  it("continues the listen after the app was closed for 4 minutes, with its total and seq", () => {
    const first = playFor(page("tab-1"), SET_A, 0, 20);
    const written = reports.length;
    seconds += 4 * MINUTE;
    const reopened = page("tab-2");
    expect(reopened.idFor("set-a")).toBe(first);
    expect(playFor(reopened, SET_A, 20, 10)).toBe(first);
    reopened.stop("set-a", 30);
    expect(last()).toMatchObject({ id: first, listenedSeconds: 13 + 10, happenedAt: T0 });
    expect(last().seq).toBeGreaterThan(reports[written - 1]?.seq ?? 0);
  });

  it("starts a new listen after the app was closed for 6 minutes", () => {
    const first = playFor(page("tab-1"), SET_A, 0, 20);
    seconds += 6 * MINUTE;
    const reopened = page("tab-2");
    const second = playFor(reopened, SET_A, 20, 10);
    expect(second).not.toBe(first);
    expect(last()).toMatchObject({ id: second, listenedSeconds: 3 });
  });

  it("starts a new listen at the first step after a stall of over 5 minutes", () => {
    const tracker = page("tab-1");
    const first = playFor(tracker, SET_A, 0, 20);
    seconds += 6 * MINUTE;
    tracker.time("set-a", 20);
    seconds += 1;
    const second = tracker.time("set-a", 21);
    expect(second).not.toBe(first);
    expect(second).toBe(tracker.idFor("set-a"));
    for (let step = 22; step <= 30; step += 1) {
      seconds += 1;
      tracker.time("set-a", step);
    }
    tracker.stop("set-a", 30);
    expect(last()).toMatchObject({ id: second, listenedSeconds: 9 });
    expect(reports.filter((r) => r.id === first).pop()?.listenedSeconds).toBe(20);
  });

  it("closes a set's listen at its own last position when another set starts with no pause", () => {
    const tracker = page("tab-1");
    const a = playFor(tracker, SET_A, 0, 8);
    const b = playFor(tracker, SET_B, 0, 5);
    expect(b).not.toBe(a);
    expect(reports.filter((r) => r.id === a).pop()).toMatchObject({
      listenedSeconds: 8,
      endPosition: 8,
      setId: "set-a",
    });
    tracker.stop("set-b", 5);
    expect(last()).toMatchObject({ id: b, setId: "set-b", listenedSeconds: 5 });
  });

  it("comes back to the first set's listen within 5 minutes, and not after", () => {
    const tracker = page("tab-1");
    const a = playFor(tracker, SET_A, 0, 10);
    playFor(tracker, SET_B, 0, 2 * MINUTE);
    expect(playFor(tracker, SET_A, 10, 5)).toBe(a);
    tracker.stop("set-a", 15);
    expect(last()).toMatchObject({ id: a, listenedSeconds: 15 });
    playFor(tracker, SET_B, 120, 6 * MINUTE);
    expect(playFor(tracker, SET_A, 15, 5)).not.toBe(a);
  });

  it("gives two pages playing the same set at once two listens", () => {
    const one = page("tab-1");
    const two = page("tab-2");
    const first = playFor(one, SET_A, 0, 10);
    const second = playFor(two, SET_A, 0, 10);
    expect(second).not.toBe(first);
  });

  it("gives two pages two listens when both start from a stored one", () => {
    const first = playFor(page("tab-0"), SET_A, 0, 10);
    seconds += 60;
    const one = page("tab-1");
    const two = page("tab-2");
    expect(one.play(SET_A, 10, false)).toBe(first);
    expect(two.play(SET_A, 10, false)).not.toBe(first);
  });

  it("lets a second page continue the listen once the first has stopped", () => {
    const one = page("tab-1");
    const first = playFor(one, SET_A, 0, 10);
    one.stop("set-a", 10);
    const two = page("tab-2");
    expect(playFor(two, SET_A, 10, 5)).toBe(first);
    two.stop("set-a", 15);
    expect(last()).toMatchObject({ id: first, listenedSeconds: 15 });
  });

  it("lets a reloaded page continue: release marks the listen as not playing", () => {
    const one = page("tab-1");
    const first = playFor(one, SET_A, 0, 10);
    one.release("set-a", 10);
    seconds += 2;
    expect(page("tab-2").play(SET_A, 10, false)).toBe(first);
  });
});

describe("createListenTracker, a listen that moved to another page", () => {
  it("goes on from what the other page reached, not from its own old total", () => {
    const one = page("tab-1");
    const id = playFor(one, SET_A, 0, 60);
    one.stop("set-a", 60);
    const two = page("tab-2");
    expect(playFor(two, SET_A, 60, 120)).toBe(id);
    two.stop("set-a", 180);
    const reached = last();
    expect(reached).toMatchObject({ id, listenedSeconds: 180 });

    expect(playFor(one, SET_A, 180, 5)).toBe(id);
    one.stop("set-a", 185);
    expect(last()).toMatchObject({ id, listenedSeconds: 185 });
    expect(last().seq).toBeGreaterThan(reached.seq);
  });

  it("writes nothing over it while it is paused here", () => {
    const one = page("tab-1");
    const id = playFor(one, SET_A, 0, 60);
    one.stop("set-a", 60);
    const two = page("tab-2");
    playFor(two, SET_A, 60, 120);
    two.stop("set-a", 180);
    const written = reports.length;

    one.flush("set-a", 60);
    one.release("set-a", 60);
    playFor(one, SET_B, 0, 5);
    expect(reports.slice(written).filter((r) => r.id === id)).toEqual([]);
    expect(createListenStore(storage).read("set-a")).toMatchObject({ listenedSeconds: 180 });
  });
});

describe("createListenTracker, a page that plays on after another took its listen", () => {
  it("keeps what it plays from then on, as a listen of its own", () => {
    const one = page("tab-1");
    const id = one.play(SET_A, 0, false);
    for (let step = 1; step <= 30; step += 1) {
      seconds += 1;
      one.time("set-a", step);
    }
    // The audio stalls for 20 seconds with no event; another page plays the set.
    seconds += 20;
    const two = page("tab-2");
    expect(two.play(SET_A, 30, false)).toBe(id);
    // It plays on here.
    let own: string | null = null;
    for (let step = 31; step <= 60; step += 1) {
      seconds += 1;
      own = one.time("set-a", step);
    }
    one.stop("set-a", 60);
    expect(own).not.toBe(id);
    // The first listen was last reported at 23 seconds: the 7 after that and
    // the 30 played since are the new listen's, so the 60 played add up.
    const mine = reports.filter((r) => r.id === own);
    expect(mine[mine.length - 1]).toMatchObject({ listenedSeconds: 37, endPosition: 60 });
    const theirs = reports.filter((r) => r.id === id);
    expect(theirs[theirs.length - 1]?.listenedSeconds).toBe(23);
  });
});

describe("createListenTracker, a storage that stops taking writes", () => {
  it("goes on reporting the listen after the page is opened again", () => {
    const items = new Map<string, string>();
    let full = false;
    const failing = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (full) throw new Error("QuotaExceededError");
        items.set(key, value);
      },
    } as unknown as Storage;
    const before = page("tab-1", createListenStore(failing));
    const id = playFor(before, SET_A, 0, 10);
    before.stop("set-a", 10);
    full = true;
    // The page is opened again: a new tab id over the same storage.
    const after = page("tab-2", createListenStore(failing));
    expect(playFor(after, SET_A, 10, 20)).toBe(id);
    after.stop("set-a", 30);
    expect(last()).toMatchObject({ id, listenedSeconds: 30 });
  });
});

describe("createListenTracker, the 5 minutes", () => {
  it("counts them from the last moment the set played, not from a play with no sound", () => {
    const tracker = page("tab-1");
    const first = playFor(tracker, SET_A, 0, 10);
    tracker.stop("set-a", 10);
    seconds += 4 * MINUTE;
    // Play and pause with nothing heard.
    tracker.play(SET_A, 10, false);
    tracker.stop("set-a", 10);
    seconds += 2 * MINUTE;
    expect(playFor(tracker, SET_A, 10, 5)).not.toBe(first);
  });

  it("a play pressed within them holds while the set takes long to start", () => {
    const tracker = page("tab-1");
    const first = playFor(tracker, SET_A, 0, 10);
    tracker.stop("set-a", 10);
    seconds += 4 * MINUTE + 50;
    tracker.play(SET_A, 10, false);
    // It loads for 20 seconds before the first step.
    seconds += 20;
    expect(tracker.time("set-a", 11)).toBe(first);
  });
});

describe("createListenTracker, when things fail", () => {
  it("never throws into the player, counts the error and still names a listen", () => {
    const broken = {
      read: () => {
        throw new Error("storage broke");
      },
      write: () => {
        throw new Error("storage broke");
      },
    };
    const tracker = page("tab-1", broken);
    const id = tracker.idFor("set-a");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(tracker.play(SET_A, 0, false)).toBe(id);
    expect(tracker.time("set-a", 5)).toBeNull();
    tracker.seeking("set-a", 9);
    tracker.stop("set-a", 9);
    tracker.flush("set-a", 9);
    tracker.release("set-a", 9);
    expect(errors).toBeGreaterThan(0);
  });

  it("ignores events of a set it isn't following", () => {
    const tracker = page("tab-1");
    expect(tracker.time("set-a", 5)).toBeNull();
    tracker.stop("set-a", 5);
    tracker.seeking("set-a", 5);
    expect(reports).toEqual([]);
    expect(errors).toBe(0);
  });
});
