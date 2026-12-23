# A listen counts from 20 seconds, whenever it was stored

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

Every count of listens took any listen with three seconds or more, the least the
server stores. Opening a set and leaving counted like hearing it. The figures
are shown on public pages, so they have to mean something.

On 2026-12-23 the owner ran a read-only query on production. Listens counted, by
the seconds asked of them:

| Any | From 15 s | From 20 s | From 30 s |
|---|---|---|---|
| 753 | 497 | 469 | 413 |

Other services: Spotify counts
[a song from 30 seconds](https://support.spotify.com/us/artists/article/how-we-count-streams/).

## Decision

A listen counts when its segments add up to **20 seconds** or more. The same
rule judges every stored listen, old and new. A listen belongs to the day and
the country it started in. Time listened stays the sum of every second,
including the listens that don't count.

The number is `COUNTED_FROM_SECONDS` in `packages/data/src/listens.ts`, applied
when reading. What is stored doesn't change.

## Alternatives considered

- **30 seconds, as Spotify does for songs.** The owner found it too long for
  people who jump from one thing to another.
- **15 seconds.** Only 28 listens apart from 20 in all the stored history, so
  the stricter of the two was chosen.
- **The rule for new listens only.** Old sets would keep counts that new ones
  can't reach, and it would look as if people had stopped listening.
- **Not storing the short ones.** Their seconds would be lost, and the number
  couldn't be changed later.

## Consequences

- Counts on the site, in the admin and in `pnpm stats` go down on the day this
  is deployed, for every set.
- Changing the number later is one line, and recounts everything.
- **Rows from before `session_id` are approximate.** Each pause was stored as a
  row of its own and nothing says which ones belong together. A long listen with
  pauses can count several times, and a short row that is dropped may be a piece
  of a long listen. How many of each isn't known.
- A count between two dates reads the whole `plays` table, because a listen is
  judged on all its seconds.
