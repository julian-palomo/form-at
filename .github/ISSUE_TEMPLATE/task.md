---
name: Task
about: One unit of work for a coding agent. One issue, one branch, one pull request.
title: ""
assignees: julian-palomo
---

<!--
The issue is the spec: the agent that implements it reads nothing else about
what to build. Fill in every section; write "None" instead of deleting one.
AGENTS.md section 2 and the implement-issue skill say how an issue is worked on.
The issue is public: nothing private in it.
-->

## Goal

<!-- One or two sentences: what exists when this is done, and who it is for. -->

## Context

<!--
Links to the records in docs/adr/, the lines of docs/IMPROVEMENTS.md or
docs/TECH_DEBT.md this comes from, and "Part of #N" when it belongs to an epic.
-->

## Workspace

<!-- The workspaces this touches: web, admin, ui, data, rum-archiver, or none. -->

## Out of scope

<!-- What looks like part of this and is not. Each line saves a question. -->

## Requirements

<!-- What must be true, one line each. Decisions already taken go here, with their link. -->

## Done when

<!--
Checks that can be run, one per line: a command and what it shows, or a test
and what it proves. "It works" is not a check. Anything a user sees also
needs renders approved through /visual-review.
-->

- [ ]

## Plan review

<!--
`reviewer`: the plan-reviewer subagent may approve the plan. `owner`: the plan
waits for the owner. The reviewer reads the plan either way. A plan that
touches dependencies, apps/web/schema.sql or D1, tickets or Stripe, the
service worker or offline audio, admin's host guard, Access or CSP,
Cloudflare, CI or .claude/ goes to the owner whatever this says.
-->

reviewer

## What this practises

<!-- The concept this issue is a chance to learn, in one line. The pull request says how it was applied. -->
