---
name: handoff
description: Close out a finished unit of work in form-at — run the checks, apply the "leave the docs true" test, stage by name, commit, run the two diff reviewers, and write the change summary. Use when an implementation is done, before /ship-pr.
---

# Handoff

Run these in order. Don't skip a step silently; if you skip one, the summary says so.

## 1. Checks

```bash
pnpm check    # fixes formatting, then tsc
pnpm verify   # checks without fixing: Biome, tsc, knip, unit tests, hook tests
```

`pnpm verify` is what CI checks short of the build and e2e, so a green
`verify` is the handoff's baseline. It needs the `routeTree.gen.ts` files that
`pnpm dev` generates.

`pnpm build` and `pnpm test:e2e` take minutes: only when the change touches
routes, the player, the service worker or CI, and ask first. Locally a full
`pnpm build` fails at the snapshot step with Cloudflare error 7403; build an app
with `pnpm -C apps/web exec vite build` instead, or rely on CI's build, and say
which.

A failure stops the handoff: report it with its output.

## 2. Leave the docs true

For every doc the change could have made false or incomplete, read what it says
now and fix it. The test is "does an existing doc now say something untrue or
incomplete?" — not "did I add a feature?". Triggers per doc:
[docs-table.md](docs-table.md). A change that fails no row and makes nothing
untrue needs no doc edit; say so.

## 3. What to stage

```bash
pnpm dump-diff                              # tracked changes vs origin/main, split by area
git ls-files --others --exclude-standard    # untracked files dump-diff doesn't show
```

List the files that belong to the task. Anything else — stray untracked files,
edits from another task — is listed separately under "not staged" and left
untouched. Never `git add -A`, `--all` or `.`.

## 4. Commit

```bash
git branch --show-current
```

If that isn't the branch this task's work belongs to, stop and say so: another
session may be using this folder (AGENTS.md §2, "one session, one folder").

Once the checks pass:

```bash
git add <path> <path> …
git commit -m "<short lowercase imperative subject>"
```

No `Co-Authored-By`, no "Generated with", no attribution of any kind. Several
commits are fine when the work splits into reviewable steps.

## 5. Run the reviewers

Every handoff runs the two read-only subagents, on a fresh dump that includes
the commit. Start both at once: they are independent. Never skip them because
their answer can be guessed.

```bash
pnpm dump-diff
```

- `constraint-reviewer` — checks the diff against AGENTS.md §1 and `.claude/rules/`.
- `docs-truth-checker` — finds doc sentences the diff made false.

`dump-diff` misses untracked files: name any that belong to the task in the
prompt to both reviewers, so they read them; stray files stay out.

Check each finding against the code. A real one is fixed, step 1's checks run
again on what changed, and the fix gets its own commit. A finding that isn't
real is dismissed with one line saying why. After fix commits, `pnpm dump-diff`
and both reviewers run once more, so the fixes are reviewed too; what that
second round finds is fixed or reported in the summary, with no third round.
If a reviewer fails to answer, the summary says so: a run with no answer is
not a review (`docs/adr/2026-12-15-every-diff-is-reviewed.md`).

A commit made after this handoff (leftover task files at `/ship-pr`, changes
asked for at `/visual-review`, a CI fix, a fix after the PR's review) goes
through `/handoff` again, so it is reviewed too.

## 6. Summary

End with the change summary from [summary-template.md](summary-template.md):
file-by-file changes, checks run and not run, what each diff reviewer found and what was done, what wasn't verified, the complex
parts in English then Spanish, the merge danger, what the work practises, and
what's needed from the repo owner. Then
`/ship-pr`, unless this is visual work still waiting for approved renders
(`/visual-review`).
