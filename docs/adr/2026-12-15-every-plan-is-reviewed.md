# Every plan is reviewed by a second agent

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Since the issue workflow arrived, a Claude Code session posts its plan on the
issue and waits for the owner's OK before writing code. The owner is the only
reader of every plan, including the small, well specified ones, and an agent
judges its own plan generously.

The owner's other repo, paste-and-taste, has run a different loop since
November 2026: a read-only subagent that didn't write the plan reads it in a
fresh context, against the issue and the code, before anyone else does. That
repo's own records say the reviewer found real problems the author had missed.
Those findings are its records, not measured here.

## Decision

- **Every plan is read by the `plan-reviewer` subagent** before any code is
  written. It answers `APPROVED`, `CHANGES` or `OWNER` in a fixed shape, and
  the answer is posted on the issue as `Plan review from Claude Code`.
- **The reviewer may approve a plan** whose issue says `reviewer` in its "Plan
  review" section. Two reviews at most; a second that doesn't approve sends
  the plan to the owner.
- **Some plans always wait for the owner**, after one review: the issue says
  `owner` or has no such section, or the plan touches dependencies,
  `apps/web/schema.sql` or D1, tickets or Stripe, the service worker or
  offline audio, admin's host guard, Access or CSP, Cloudflare, CI or
  `.claude/`. These are the places where a mistake deletes data, takes money
  or exposes the dashboard.
- **The reviewer runs on Opus**, the owner's choice. It reads the web to check
  versions and documentation, and runs nothing.
- **Issues follow `.github/ISSUE_TEMPLATE/task.md`**, whose "Done when" lists
  checks that can be run: the reviewer measures the plan against them.
- **Teach as you go.** Sessions explain what each step is for, briefly, and
  each issue and PR names what it practises. The owner asked for it.

## Alternatives considered

- **The owner approves every plan**, as before. The safest, and the owner
  becomes the queue for every issue, the well specified ones included.
- **Review only the plans the reviewer can approve.** One subagent run fewer,
  but the riskiest plans would be the only ones without a second reader.
- **A different model for the reviewer than for the implementer** (Fable, as
  in paste-and-taste). A second model is less likely to share the author's
  blind spots, but it spends scarcer credits. Not chosen.
- **Give the reviewer a shell** so it can run checks. It could then change
  the repo; the hooks guard against mistakes, not a reviewer that edits.

## Consequences

- Every issue spends one or two reviewer runs.
- Plans in the listed areas still wait for the owner, so the riskiest work
  isn't faster; it arrives already checked.
- The reviewer and the implementer run on the same model and can share blind
  spots. Tests, the PR review and the owner's merge stay the safety net.
- The quality of the issue decides the quality of the review: an issue with
  no runnable "Done when" gives the reviewer nothing to measure.
- The reviewer can't run anything, so what only a run can show is listed in
  its answer under "Needs a run".
