// Time listened as audio that played: how far the position moved, never more
// than the time that passed, and nothing for a pause, a stall or a seek. Plain
// arithmetic on what it is told, so it runs the same in a test.

/** A moment on both of the device's clocks, in ms. */
export type Moment = {
  /** `Date.now()`: goes on while the device sleeps, and can be changed. */
  wall: number;
  /** `performance.now()`: can't be changed, and may stop while the device sleeps. */
  steady: number;
};

/** What a step may add over the time that passed: a `timeupdate` isn't exact. */
const SLACK_SECONDS = 0.5;

export type ListenClock = {
  /** The set starts or resumes at this position. */
  play: (position: number, now: Moment) => void;
  /** The position the set has reached. */
  time: (position: number, now: Moment) => void;
  /** The position was moved by hand: nothing is counted across it. */
  seek: (position: number, now: Moment) => void;
  /** The set stops at this position, counted up to it. */
  stop: (position: number, now: Moment) => void;
  /** The seconds that played so far. */
  seconds: () => number;
};

export function createListenClock(): ListenClock {
  let total = 0;
  let last: { position: number; now: Moment } | null = null;

  const step = (position: number, now: Moment) => {
    if (!last || !Number.isFinite(position)) return;
    const moved = position - last.position;
    // The larger of the two: one clock may have slept, the other been changed.
    const passed = Math.max(now.wall - last.now.wall, now.steady - last.now.steady) / 1000;
    if (moved > 0) total += Math.min(moved, Math.max(passed, 0) + SLACK_SECONDS);
    last = { position, now };
  };

  return {
    play: (position, now) => {
      if (Number.isFinite(position)) last = { position, now };
    },
    time: step,
    seek: (position, now) => {
      if (last && Number.isFinite(position)) last = { position, now };
    },
    stop: (position, now) => {
      step(position, now);
      last = null;
    },
    seconds: () => total,
  };
}
