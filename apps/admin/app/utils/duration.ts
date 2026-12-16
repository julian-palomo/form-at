/** A set's length in seconds from its "H:MM:SS" or "M:SS" text; null for anything else. */
export function durationToSeconds(duration: string | undefined | null): number | null {
  if (!duration || !/^\d+(:\d{1,2}){1,2}$/.test(duration)) return null;
  const seconds = duration.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  return seconds > 0 ? seconds : null;
}
