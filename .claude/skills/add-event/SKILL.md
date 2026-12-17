---
name: add-event
description: Add or update a form:at night in packages/data/src/events.ts — the entry, its flyer, and the admin sample data. Use when announcing an event or filling in its lineup or description.
---

# Add an event

How form:at 004 was added (commits `959ffb9`, `46f37ed`, `b4e31d3`).

## 1. The entry

Add it to `packages/data/src/events.ts`, following the `Event` type and the
neighbouring entries:

| Field | Value |
|---|---|
| `id` | `format-00N` |
| `title` | `Form:at 00N` |
| `shortName` | `00N`; initials and the year for a night with a name, e.g. `SS26`. Shown under the flyer in the sets page's filter |
| `date` | ISO |
| `onSaleDay` | optional, ISO: the day its tickets go on sale on the site, before `date`. Ask the owner; leave it out for a night sold elsewhere or at the door only. The admin's charts mark it |
| `venue` | the full venue text |
| `capacity` | optional: how many people the venue holds. Ask the owner. The admin door shows room left against it, and the counts alone without it |
| `city` | short and display-safe, e.g. "Glasgow" |
| `lineupIds` | DJ ids, headline first; `[]` until announced |
| `audio` | the genres line |
| `runtime` | e.g. `"23:00 — tbc"` |

`runtime` stays start-only until the closing time is booked. An unparseable end
puts no end time on calendars or in the JSON-LD, where a guessed one would land
in people's calendars.

`description` is optional and becomes the event page's intro and meta
description. Use it for what the structured fields can't say.

## 2. What follows automatically

**The admin trend marker:** `apps/admin/app/utils/milestones.ts` maps every
event in `events.ts`, and each `onSaleDay` to a `sale` line of its own
(`saleMilestones`), so nothing to edit there. `milestones.test.ts` compares
against `events` itself and needs no change either.

**The admin door:** `/door` works on the soonest night that hasn't ended
(`apps/admin/app/utils/doorNight.ts`), so the new night takes over the door
from noon the day after the previous one. Its door price is set on the page
the first time, by an admin; no D1 command is needed.

## 3. Manual pieces

- **Sample data:** `apps/admin/app/data/sample-stats.ts` has a hand-written
  milestone per event for the dev dashboard, plus a `sale` line for a night
  with an `onSaleDay`. Add or rename the matching lines, and update
  `admin-stats.test.ts` (it lists the milestones one by one, on-sale days
  included) and `sample-stats.test.ts` (its list of kinds) if they assert on
  them.
- **Flyer** (optional `flyer`): the original goes in
  `apps/web/images-source/events/<name>.jpg` and the entry gets
  `flyer: "events/<name>"`, like 001–003. Ask first, then
  `pnpm --filter @form-at/web optimize-images`. Commit only the generated
  `apps/web/public/images/events/<name>-…` variants.
- **Home art** (optional `homeArt`): the image the home page shows while the
  night's tickets are on sale. It is the flyer's artwork alone on a
  transparent background (a PNG with alpha), at least 1080px wide, saved as
  `apps/web/images-source/events/<name>-home.png`, with
  `homeArt: "events/<name>-home"` on the entry and the same
  `optimize-images` run. 004's was cut from the poster by keeping each pixel
  as opaque as it is gold (red minus blue), which drops a purple and black
  background; another poster needs its own cut. Without `homeArt` the home
  shows the night's line and button with no image.
- **Lineup:** new DJs go through `/add-dj` first.

## 4. After the night

Nothing to edit. A night is past from noon UTC on the day after its `date`
(`hasEnded` in `packages/data/src/events.ts`): from then the events list shows
it under `sequence_log`, the DJ page under `deployment_history`, its event page
drops the calendar button and buy block, and the home and `/tickets` stop
pointing at it. The server reads the date on every request, so no deploy is
needed either; a device with the page in the service worker's `pages-v1` cache
sees the cached copy once more before the revalidated one.

## 5. Check and show

- `pnpm check`, `pnpm test`.
- Screenshots at 375px of the events list and the event page (`/visual-review`).
