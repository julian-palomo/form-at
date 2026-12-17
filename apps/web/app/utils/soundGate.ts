// Whether an interface sound may play now. Sounds are a quiet double of what
// the screen already shows, so they give way to everything else: never while
// a set plays (the owner's rule), never before the visitor has touched the
// page, and never two within SOUND_GAP_MS.
export const SOUND_GAP_MS = 120;

export function mayPlay({
  interacted,
  playing,
  lastAt,
  now,
}: {
  /** A tap or a key has reached the page. */
  interacted: boolean;
  /** The player is playing a set (playerSlice's isPlaying). */
  playing: boolean;
  /** When the last sound played, on the same clock as `now`. */
  lastAt: number;
  now: number;
}): boolean {
  return interacted && !playing && now - lastAt >= SOUND_GAP_MS;
}
