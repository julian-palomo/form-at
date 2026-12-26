import { useRefresh } from "@form-at/ui";
import { useOnline } from "./useOnline";

const REFRESH_MS = 10_000;

/**
 * Public figures kept up to date from `/api/figures`: on loading, because the
 * service worker can paint a page saved on the last visit, and every 10 seconds
 * while the page is visible and online. A read that fails, or whose answer
 * `isFigures` refuses, leaves the last ones. With none to start from it reads nothing, so a block that
 * wasn't there on loading never pushes the page down.
 */
export function useFigures<T, Initial extends T | null>(
  path: string,
  initial: Initial,
  isFigures: (raw: unknown) => raw is T,
): T | Initial {
  const isOnline = useOnline();
  const { data } = useRefresh<T>({
    read: async () => {
      const response = await fetch(path);
      if (!response.ok) throw new Error(`figures answered ${response.status}`);
      const answer: unknown = await response.json();
      if (!isFigures(answer)) throw new Error("figures of another shape");
      return answer;
    },
    initial,
    everyMs: REFRESH_MS,
    merge: (_, next) => ({ data: next, isComplete: true }),
    isEnabled: isOnline && initial !== null,
    readsOnMount: true,
  });
  return data ?? initial;
}
