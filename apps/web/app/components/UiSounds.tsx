import { useEffect } from "react";
import { useStore } from "~/store";
import { mayPlay } from "~/utils/soundGate";
import { type UiSound, hasSoundContext, playSound, prepareSounds } from "~/utils/uiSounds";
import { applyUiSoundsFlagFromUrl, uiSoundsOn } from "~/utils/uiSoundsFlag";

const CONTROL = "a, button, [role='button']";
const SILENCED = '[data-ui-sound="off"]';

// A link that takes the visitor out of the site (another origin, an app
// scheme, a new tab) or downloads: the page goes and the sound would be cut.
function leavesSite(control: Element): boolean {
  if (!(control instanceof HTMLAnchorElement)) return false;
  if (control.target === "_blank" || control.hasAttribute("download")) return true;
  return control.href !== "" && new URL(control.href).origin !== window.location.origin;
}

// Inside a root marked silent, or anywhere in a dialog that holds one (the
// Story flows play a set's excerpt without the player, and their Modal's
// close button sits outside the flow's root).
function silenced(el: Element): boolean {
  return el.closest(SILENCED) !== null || el.closest("dialog")?.querySelector(SILENCED) != null;
}

// Which sound a click asks for. Everything a tap activates and the site
// answers keys; changing section ticks (`data-sound="tick"`: the nav, the
// logo, the 404's way home). Silent: what's marked `data-ui-sound="off"` (the
// controls that start, stop or seek the music, the Story flows), links that
// leave the site or download, and anything that isn't a control (typing,
// dragging, scrolling). A click on a dialog itself, outside its content,
// closes it, so it keys too. A disabled control gets no click at all.
function soundFor(target: EventTarget | null): UiSound | null {
  if (!(target instanceof Element) || silenced(target)) return null;
  const control = target.closest(CONTROL);
  if (!control) return target instanceof HTMLDialogElement ? "key" : null;
  if (control.closest('[data-sound="tick"]')) return "tick";
  return leavesSite(control) ? null : "key";
}

// Set while UiSounds is mounted: how something other than a click (a
// completed swipe) asks for a sound.
let request: ((sound: UiSound) => void) | null = null;

/**
 * Asks for a sound from code, inside the gesture that earned it: a swipe
 * that changed tab asks for the tick as it navigates. The gate decides, as
 * for a click.
 */
export function requestUiSound(sound: UiSound): void {
  request?.(sound);
}

/**
 * The interface sounds (utils/uiSounds.ts), on by default behind the kill
 * switch in utils/uiSoundsFlag.ts. A device that opted out with
 * `?sounds=off`, or every device when the switch is off, hears nothing and
 * never makes an audio context. No visible toggle. Mounted once in
 * __root.tsx. Every sound asks the gate (utils/soundGate.ts)
 * first: none while a set plays, before the first tap or key, or within
 * 120ms of the last.
 */
export function UiSounds() {
  useEffect(() => {
    applyUiSoundsFlagFromUrl();
    let interacted = false;
    let lastAt = Number.NEGATIVE_INFINITY;

    const tryPlay = (sound: UiSound) => {
      const now = performance.now();
      if (!mayPlay({ interacted, playing: useStore.getState().isPlaying, lastAt, now })) return;
      lastAt = now;
      playSound(sound);
    };

    const onFirstTouch = () => {
      interacted = true;
    };
    // Capture: the context is made ready inside the gesture, before any
    // handler can stop the click. The decision waits a turn, so it reads the
    // state after the control's own handler (a press that starts a set
    // plays no sound).
    const ask = (sound: UiSound) => {
      if (!uiSoundsOn()) return;
      prepareSounds();
      window.setTimeout(() => tryPlay(sound), 0);
    };
    const onClick = (e: MouseEvent) => {
      const sound = soundFor(e.target);
      if (sound) ask(sound);
    };
    // Escape closes the open dialog: the same key as its close button.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const dialog = document.querySelector("dialog[open]");
      if (dialog && !silenced(dialog)) ask("key");
    };
    request = ask;

    // A set finishing its save while the page is in view. A set rehydrated
    // as saved was never `downloading` in this page's life, so it's silent.
    const unsubscribe = useStore.subscribe((state, prev) => {
      if (state.offlineSets === prev.offlineSets) return;
      if (!uiSoundsOn() || document.visibilityState !== "visible" || !hasSoundContext()) return;
      const finished = Object.entries(state.offlineSets).some(
        ([id, now]) => now.status === "saved" && prev.offlineSets[id]?.status === "downloading",
      );
      if (finished) tryPlay("chime");
    });

    document.addEventListener("pointerdown", onFirstTouch, true);
    document.addEventListener("keydown", onFirstTouch, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      request = null;
      unsubscribe();
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onFirstTouch, true);
      document.removeEventListener("keydown", onFirstTouch, true);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  return null;
}
