import type { OfflineSetState } from "~/store/offlineSlice";

// The space used: the bytes the given sets take on this device, summed from
// what was stored for each one that is saved.
export function savedBytes(offlineSets: Record<string, OfflineSetState>, ids: string[]): number {
  let total = 0;
  for (const id of ids) {
    const state = offlineSets[id];
    if (state?.status === "saved") total += state.bytesTotal;
  }
  return total;
}

type Estimate = { quota?: number; usage?: number };

// What the browser's storage estimate says is used and left, for the bar and
// the "free" line. Null when the estimate could not be read or holds no
// usable figures: the caller then shows neither, never a 0.
export function spaceLeft(
  estimate: Estimate | null,
): { usedShare: number; freeBytes: number } | null {
  if (!estimate) return null;
  const { quota, usage } = estimate;
  if (quota === undefined || usage === undefined) return null;
  if (!Number.isFinite(quota) || !Number.isFinite(usage) || quota <= 0) return null;
  const used = Math.min(Math.max(usage, 0), quota);
  return { usedShare: used / quota, freeBytes: quota - used };
}
