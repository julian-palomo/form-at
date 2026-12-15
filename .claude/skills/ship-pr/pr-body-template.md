# PR body template

Same shape as the repo's recent PRs (e.g. #91). English only. No attribution.

```markdown
Closes #N. Part of #M.

## Before

- What a user (or a developer) saw or had before this change.

## After

- What they see or have now. Bold the lead word of each point.

## How

- `path/file.tsx`: what changed in it.
- …

## Complex parts

- **<name>** (`file.ts:123`): what it does and why it has to be that way.

## Tests

- New or changed tests, what each asserts.
- `pnpm verify` passes (Biome, tsc, knip, unit tests, hook tests). (Plus anything else run.)
- Diff reviewers: what each found, what was fixed, what was dismissed and why.

## Not verified

- Device / iOS / production, and what was checked instead (e.g. screenshots at
  375px in headless Chromium).

## Merge danger

- **One-way or two-way door**: can a revert alone undo the merge? A D1
  migration, an R2 write, a service worker change that reaches installed
  apps, or anything Stripe sees is one-way.
- **Blast radius**: who or what breaks if this is wrong (buyers, the door,
  saved sets, admin, only developers), and how it would show.

## What this practises

- The concept the issue's "What this practises" names, and one sentence on how
  it was applied here.
```
