// Cloudflare's country field is stored as received: a two-letter code, `XX`
// when it has no data, `T1` for the Tor network; the beacon stores `unknown`
// when the field is absent.
const NO_COUNTRY = new Set(["unknown", "XX"]);

export const UNKNOWN_COUNTRY = "Unknown";

/**
 * The English name of a stored country code. A code that can't be named is
 * shown as it is: `Intl.DisplayNames#of` throws on a malformed code, and one
 * listen from such a code must not take the whole block down.
 */
export function countryName(code: string): string {
  if (NO_COUNTRY.has(code)) return UNKNOWN_COUNTRY;
  if (code === "T1") return "Tor network";
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
