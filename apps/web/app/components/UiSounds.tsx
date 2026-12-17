import { useEffect } from "react";
import { useStore } from "~/store";
import { mayPlay } from "~/utils/soundGate";
import { type UiSound, hasSoundContext, playSound, prepareSounds } from "~/utils/uiSounds";

const CONTROL = "a, button, [role='button']";

// Which sound a click asks for: a nav tab ticks (NavLinks marks its tabs
// `data-sound="tick"`), a control with a bracket label of its own keys, and
// everything else is silent. Nothing sounds inside a `data-ui-sound="off"`
// root, or anywhere in a dialog holding one: the Story flows, which play a
// set's excerpt without the player.
function soundFor(target: EventTarget | null): UiSound | null {
  if (!(target instanceof Element)) return null;
  if (target.closest('[data-ui-sound="off"]')) return null;
  if (target.closest("dialog")?.querySelector('[data-ui-sound="off"]')) return null;
  const control = target.closest(CONTROL);
  if (!control) return null;
  if (control.closest('[data-sound="tick"]')) return "tick";
  const ownsBracket = [...control.querySelectorAll("[data-bracket]")].some(
    (bracket) => bracket.closest(CONTROL) === control,
  );
  return ownsBracket ? "key" : null;
}

/**
 * The interface sounds (utils/uiSounds.ts), on by default with no toggle.
 * Mounted once in __root.tsx. Every sound asks the gate (utils/soundGate.ts)
 * first: none while a set plays, before the first tap or key, or within
 * 120ms of the last.
 */
export function UiSounds() {
  useEffect(() => {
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
    const onClick = (e: MouseEvent) => {
      const sound = soundFor(e.target);
      if (!sound) return;
      prepareSounds();
      window.setTimeout(() => tryPlay(sound), 0);
    };

    // A set finishing its save while the page is in view. A set rehydrated
    // as saved was never `downloading` in this page's life, so it's silent.
    const unsubscribe = useStore.subscribe((state, prev) => {
      if (state.offlineSets === prev.offlineSets) return;
      if (document.visibilityState !== "visible" || !hasSoundContext()) return;
      const finished = Object.entries(state.offlineSets).some(
        ([id, now]) => now.status === "saved" && prev.offlineSets[id]?.status === "downloading",
      );
      if (finished) tryPlay("chime");
    });

    document.addEventListener("pointerdown", onFirstTouch, true);
    document.addEventListener("keydown", onFirstTouch, true);
    document.addEventListener("click", onClick, true);
    return () => {
      unsubscribe();
      document.removeEventListener("pointerdown", onFirstTouch, true);
      document.removeEventListener("keydown", onFirstTouch, true);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  return null;
}
