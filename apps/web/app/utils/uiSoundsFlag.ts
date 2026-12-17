import { safeLocal } from "~/utils/safeStorage";

// Who hears the interface sounds (UiSounds). The same pattern as
// storyAvailability.ts and storyFlag.ts: a switch in code for everyone, and a
// per-device choice by visiting any page with `?sounds=off` (opt out) or
// `?sounds=on` (back in), never a visible control. Its own key: devmode and
// the story flag have nothing to do with hearing the sounds.
const UI_SOUNDS_KEY = "form-at-sounds";
const OPTED_OUT = "off";

/**
 * KILL SWITCH. true: every visitor hears the interface sounds, except a
 * device that opted out with `?sounds=off`. false: nobody hears them,
 * whatever a device chose. A one-line PR setting it to false is the rollback
 * (ADR 2026-12-17-interface-sounds.md).
 */
export const UI_SOUNDS_FOR_EVERYONE = true;

/** Whether this device hears the interface sounds. */
export function uiSoundsOn(forEveryone: boolean = UI_SOUNDS_FOR_EVERYONE): boolean {
  return forEveryone && safeLocal.get(UI_SOUNDS_KEY) !== OPTED_OUT;
}

/** Applies `?sounds=off|on` from the current URL, if present. */
export function applyUiSoundsFlagFromUrl(search = window.location.search): void {
  const requested = new URLSearchParams(search).get("sounds");
  if (requested === "off") safeLocal.set(UI_SOUNDS_KEY, OPTED_OUT);
  else if (requested === "on") safeLocal.remove(UI_SOUNDS_KEY);
}
