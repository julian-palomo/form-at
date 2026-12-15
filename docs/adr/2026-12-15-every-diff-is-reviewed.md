# Every diff is reviewed before its PR opens

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

`/handoff` had two read-only review subagents, `constraint-reviewer` (the diff
against AGENTS.md §1 and `.claude/rules/`) and `docs-truth-checker` (doc
sentences the diff made false), but only offered them. They ran when someone
said yes. The owner noticed that work done from claude.ai threads got fewer
reviews than work in his local sessions, and asked for every session to use
them.

On the five PRs of 15 Dec 2026 that ran them (#149, #150, #151, #154, #155),
they found something real every time: stale docs, a hook that passed on empty
input, false positives in a guard. Each was fixed before the PR opened; each
PR body's "Tests" section lists what they found.

## Decision

- **Every handoff runs both reviewers**, at once, on a fresh `pnpm dump-diff`
  taken after the commit, so they see what will be pushed.
- **Each finding is checked against the code.** A real one is fixed in its own
  commit; one that isn't is dismissed with a reason.
- **One more round after fixes**, so the fixes are reviewed too. What it finds
  is fixed or reported; there is no third round.
- **The summary and the PR body say** what each reviewer found and what was
  done.
- **Later commits go through `/handoff` again**: leftover files at `/ship-pr`,
  changes asked for at `/visual-review`, CI fixes and review fixes.

## Alternatives considered

- **Keep offering them.** Depends on someone saying yes, which is the gap that
  led here.
- **A CI job that reviews the PR.** Needs an API key in CI, and reviews only
  after the PR opens, when a fix is another push and another CI run.
- **Review before the commit, from the working tree.** Works, but a fix then
  mixes into the reviewed commit, and the reviewers may see files that won't
  be staged.

## Consequences

- Every handoff costs a Sonnet run and a Haiku run, plus a second round when
  something was fixed. Time and tokens per run were not measured.
- The reviewers check rules and docs, not behaviour: tests and CI still do
  that.
- A cloud thread gets the same review as a local session, as long as it follows
  `/handoff`.
