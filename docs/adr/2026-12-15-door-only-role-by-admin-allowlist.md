# The door-only role is everyone who isn't on the admin list

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

People outside the collective work the door from the next night on. They need
`/door` on their phone: the list of paid tickets, check-in, the scanner and
the `+1`/`−1` counter. They must not see buyers' emails, download the CSV,
change the door price or reach any other section.

Cloudflare Access decides who reaches `admin.formatglasgow.com` at all, by
email, and tells the app who that is in a signed token. It knows nothing about
what each person may do once inside. The repo is public, so no email can be
committed.

A server function's URL (`/_serverFn/<id>`) doesn't say which function it
calls, so a check on the request path can't keep someone away from one.

## Decision

- **One list, of admins.** `ADMIN_EMAILS`, a Pages secret on `form-at-admin`,
  holds the collective's emails. Anyone else Access lets in is door-only. A
  missing or empty list makes everyone door-only.
- **`server.ts` works out the role once per request**, after the host guard,
  and answers a door-only person a plain 404 on any path that isn't the door,
  its two write endpoints or a server function (`utils/accessRole.ts`). A
  path with an escape (`%`), or a request whose raw URL has a backslash,
  never counts as one of those: the router reads such a path differently
  from `server.ts`, so one that looks like a server function's can route to
  another endpoint.
- **Each server function that isn't the door's refuses a door-only caller
  itself** (`assertAdminRole`), and a unit test reads the source so a new one
  is refused by default.
- **Each endpoint only the collective uses checks for an admin itself**
  before it does its work (upload, presign, restore, send-push, the door
  price, the CSV). The path check is one wall; this is the second.
- **A door-only person's browser never receives an email.** The loader sends
  their list with every email removed; a search by email runs on the server
  and answers with row keys, and only for a whole email.
- **On the public host, a request with no verifiable identity is door-only.**
  Access gives every request there a token, so one that doesn't verify gets
  the least. On localhost and outside Cloudflare there is no token to read,
  and a request has no role.

## Alternatives considered

- **A list of door people.** Shorter on a normal week, but an email added to
  the Access policy and forgotten on the list would be a full admin.
- **A second hostname with its own Access application.** A clean wall, but
  the host guard would have to accept a second host and a second audience:
  two security controls to change instead of none.
- **A separate app for the door.** The strongest separation and the most
  work, for one page.
- **Access groups in the token.** One-time-PIN logins carry no group claim.
- **Leaving a request with no verifiable identity without a role.** It keeps
  the aggregate pages up when Cloudflare's key endpoint can't be reached, but
  it makes "couldn't tell who this is" the most trusted case.
- **Search by name only.** It would close the leak described below; the owner
  asked for search by email.
- **Search by any piece of an email.** Friendlier to type, but each answer
  says whether the piece is there, so a buyer's email can be spelled out one
  letter at a time.

## Consequences

- Adding a door person is one step in Cloudflare (the Access policy). Adding
  an admin is two (the policy and the secret).
- The secret must exist before this deploys. Without it everyone, the owner
  included, sees the door only.
- A door-only person can confirm that a whole email they know or guess
  bought a ticket. Accepted.
- If the app can't fetch Access's signing keys, admins get 404 on every page
  but the door until it can.
- No test passes a real Access identity through `server.ts`: unit tests can't
  run the SSR handler, e2e has no Cloudflare env, and preview deployments
  answer 404. The first proof is production (`docs/TECH_DEBT.md` item 40).
