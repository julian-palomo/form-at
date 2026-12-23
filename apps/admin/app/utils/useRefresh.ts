import { useEffect, useEffectEvent, useState } from "react";

type Options<T> = {
  /** Asks again. Null means there was nothing to read, and counts as a failure. */
  read: () => Promise<T | null>;
  initial: T | null;
  everyMs: number;
  /** Puts a new answer over the last one, and says whether all of it was read. */
  merge: (previous: T | null, next: T) => { data: T; isComplete: boolean };
};

type Refreshed<T> = {
  data: T | null;
  /** The last try didn't read everything: some of `data` is older than it. */
  hasFailed: boolean;
  /** This device's time when `data` last changed, and when all of it was last
   *  read. Null until the page has loaded, so both renders match. */
  answeredAt: number | null;
  completeAt: number | null;
};

/**
 * Keeps an answer up to date while its page is on screen: every `everyMs`,
 * once on coming back to the page, never while it is hidden, and never before the
 * last read has answered or failed. A read that takes longer than `everyMs`
 * counts as failed and its answer is dropped, so one that never answers can't
 * stop the next.
 *
 * `initial` is dated when the page mounts, so it must be a fresh read: a route
 * that loads it keeps nothing in the router's cache (`gcTime: 0`).
 */
export function useRefresh<T>({ read, initial, everyMs, merge }: Options<T>): Refreshed<T> {
  const [state, setState] = useState<Refreshed<T>>(() => ({
    data: initial,
    hasFailed: initial === null || !merge(null, initial).isComplete,
    answeredAt: null,
    completeAt: null,
  }));

  const ask = useEffectEvent(async (isCurrent: () => boolean) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const next = await Promise.race([
        read(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("no answer in time")), everyMs);
        }),
      ]);
      if (!isCurrent()) return;
      if (next === null) throw new Error("nothing to read");
      const answeredAt = Date.now();
      setState((last) => {
        const { data, isComplete } = merge(last.data, next);
        return {
          data,
          hasFailed: !isComplete,
          answeredAt,
          completeAt: isComplete ? answeredAt : last.completeAt,
        };
      });
    } catch {
      if (isCurrent()) setState((last) => ({ ...last, hasFailed: true }));
    } finally {
      clearTimeout(timer);
    }
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: an Effect Event never goes in a dependency list; Biome doesn't know useEffectEvent.
  useEffect(() => {
    const loadedAt = Date.now();
    setState((last) => ({
      ...last,
      answeredAt: loadedAt,
      completeAt: last.hasFailed ? null : loadedAt,
    }));

    let isHere = true;
    let isAsking = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const refresh = async () => {
      if (isAsking) return;
      isAsking = true;
      await ask(() => isHere);
      isAsking = false;
    };
    const start = () => {
      clearInterval(timer);
      timer = setInterval(refresh, everyMs);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refresh();
        start();
      } else {
        clearInterval(timer);
      }
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      isHere = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [everyMs]);

  return state;
}
