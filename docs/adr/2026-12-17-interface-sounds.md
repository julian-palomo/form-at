# Interface sounds are on by default behind a kill switch, with no toggle, and never with a set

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

The sounds are on by default, with no toggle (owner, 2026-12-17). A "sound
off" button on a music site would read as muting the site while the set keeps
playing.

**Rollback lever.** They ship behind a kill switch, like the Story video
(`storyAvailability.ts`):
- `UI_SOUNDS_FOR_EVERYONE = true` in `apps/web/app/utils/uiSoundsFlag.ts`. A
  one-line PR setting it to `false` turns the sounds off for everyone at once,
  whatever a device chose.
- Per device, visiting any page with `?sounds=off` opts out and `?sounds=on`
  opts back in, kept in localStorage. It's for testing and for whoever asks;
  there's no control on the page.
- Where the sounds are off, nothing plays and no `AudioContext` is ever
  made.

What keeps them out of the way is the gate (`utils/soundGate.ts`). They never
play while a set plays, before the first tap or key, or within 120 ms of the
last.

They're short (under 150 ms), quiet, and follow the device's volume. On
iPhone, Web Audio's ambient session also follows the silent switch; the check
on a real iPhone is #144.

Which control makes which sound follows one rule, so the same kind of action
sounds the same everywhere (owner, 2026-12-17, after hearing a first version
that sounded only for bracket labels):

- **tick:** changing section. The nav tabs, the desktop nav, the header logo,
  the 404's link home, and a completed tab swipe.
- **key:** every other control a tap activates and the site answers. That
  covers buttons, cards, icon buttons, the filter toggles and chips, the
  search's ×, and the dialogs' options and close (by button, a click outside
  or Escape).
- **chime:** a set saved for offline, finished while the page is in view.
- **Silent:**
  - anything while a set plays;
  - every control that starts, stops or seeks the music (▶, `play_set`,
    `play_latest`, the players' transport, the progress bar) and the whole
    Story flow, since the music answers them;
  - typing, dragging and scrolling;
  - links that leave the site or download;
  - disabled controls.

The tick's and the key's pitch wander by about ±3% on each play, as Material
and Apple advise for sounds heard often
(https://m2.material.io/design/sound/applying-sound-to-ui.html,
https://m2.material.io/design/sound/sound-choreography.html,
https://developer.apple.com/videos/play/wwdc2023-10271). In code: the key is the default for
any `a`, `button` or `[role=button]`; music controls opt out with
`data-ui-sound="off"`; links that leave or download are detected; navigation
opts in to the tick with `data-sound="tick"`.

## Alternatives considered

- **Only bracket labels key** (the first version). Rejected after hearing it
  on the Pixel: cards and icons stayed silent while chips spoke, which read as
  random.
- **Off by default, with a toggle in the home's link row and the desktop
  header.** Recommended in the plan, for Material's discretion guidance. The
  owner chose on, with no toggle, and a kill switch in code.
- **An always-visible toggle, as on julianpalomo.dev.** The phone has no free
  chrome for it, and the label would suggest it mutes the music.

## Consequences

- The only thing stored is a device's opt-out (`?sounds=off`), in
  localStorage; no cookie. Everyone else follows the kill switch in code.
- The `AudioContext` is created on the first click or key that asks for a
  sound, inside that gesture. A page whose visitor never presses a sounding
  control never makes one.
- Every sound must double something visible, so turning the volume down loses
  nothing.
- A flow that plays a set's audio outside the player marks its root
  `data-ui-sound="off"`. The Story flows do.
- A new control that starts, stops or seeks the music must carry
  `data-ui-sound="off"`. Without it, the default key would sound over the
  set's start.
- Escape doesn't count as a gesture that starts audio (HTML's
  activation-triggering input events). So it keys only once an earlier press
  has started the sound context.
