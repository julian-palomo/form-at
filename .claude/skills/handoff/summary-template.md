# Change summary template

The repo owner pastes this, or the PR link, into another chat, so it has to stand
alone. Plain words; no "as discussed".

```markdown
## What changed
- `path/to/file.ts` — what changed, and why, in one line.
- …

## Checks
- Ran: `pnpm verify` ✓ (Biome, tsc, knip, unit tests, hook tests), …
- Not run: `pnpm test:e2e` (why), `pnpm build` (why) …
- Diff reviewers: what each found, what was fixed, what was dismissed and why.

## Not verified
- On a device (Pixel / installed PWA), on iOS (no iPhone: goes on the iPhone list in TECH_DEBT/IMPROVEMENTS), in production — whichever apply, and what was checked instead.

## Complex parts
For each tricky piece — a guard, an edge case, a non-obvious algorithm:

**<name>** (`file.ts:123`)
EN: what it does and why it has to be that way, in plain words.
ES: lo mismo, en español.

## Merge danger
One-way or two-way door (can a revert alone undo it? A D1 migration, an R2
write, a service worker change or anything Stripe sees is one-way), and the
blast radius: who or what breaks if it's wrong.

## What this practises
The concept the issue names, and one sentence on how it was applied here.

## Needs from you
- Anything to run (Cloudflare writes, a device check), approve or decide. "Nothing" if nothing.
```

The PR body (`/ship-pr`) reuses "What changed", "Complex parts", "Merge
danger" and "What this practises" in English only.
