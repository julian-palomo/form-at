# Interface sounds are on for everyone, with no toggle, and never with a set

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

The owner picked the web's interface sounds from the interactive prototype
(#175, part of #145):
- the "system syntax" pack, with the 909 pack's hi-hat on the nav;
- the owner's rule that no interface sound plays while music does.

The plan asked whether sounds should be on or off by default, and where a
toggle would live. julianpalomo.dev keeps an always-visible toggle and a
cookie. Material's sound guidance asks for no sound where the context may be
discreet (https://m2.material.io/design/sound/applying-sound-to-ui.html).

## Decision

The sounds are on for everyone, with no toggle (owner, 2026-12-17). A "sound
off" button on a music site would read as muting the site while the set keeps
playing.

What keeps them out of the way is the gate (`utils/soundGate.ts`). They never
play while a set plays, before the first tap or key, or within 120 ms of the
last.

They're short (under 150 ms), quiet, and follow the device's volume. On
iPhone, Web Audio's ambient session also follows the silent switch; the check
on a real iPhone is #144.

## Alternatives considered

- **Off by default, with a toggle in the home's link row and the desktop
  header.** Recommended in the plan, for Material's discretion guidance. The
  owner chose on, with no toggle.
- **An always-visible toggle, as on julianpalomo.dev.** The phone has no free
  chrome for it, and the label would suggest it mutes the music.

## Consequences

- No setting is stored: nothing in localStorage, no cookie.
- The `AudioContext` is created on the first click or key that asks for a
  sound, inside that gesture. A page whose visitor never presses a sounding
  control never makes one.
- Every sound must double something visible, so turning the volume down loses
  nothing.
- A flow that plays a set's audio outside the player marks its root
  `data-ui-sound="off"`. The Story flows do.
