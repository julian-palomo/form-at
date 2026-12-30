# A phone reports a listen's total, and the server keeps the largest

- **Status:** Accepted
- **Date:** 2026-12-24

## Context

A listen reached the server in pieces: each pause, change of set or checkpoint
sent "this many seconds more", and the pieces were added up when read. That only
gives the right number when every piece arrives exactly once, and a phone can't
promise it. It can't know whether a message arrived: the answer may be lost, the
app may be closed, the network may be gone. Two defects of this kind lost
listens for months (#219, #221), and reading the rest of the path found more
(#224): the endpoint answered a success when it refused a listen and when the
database failed, so the phone's queue dropped what was never stored; the queue
was replayed from two places with nothing to make a second copy harmless; a
message sent late was dated when it arrived.

## Decision

A message is made so that sending it again changes nothing, and then the phone
is free to send again whenever it isn't sure.

- A listen has an id made on the phone and one row in `listens`. Its message is
  a **report**: the listen's whole state and its running total, "listen X has
  reached 340 seconds". The row keeps the largest total and the largest `seq`;
  the set, the country and the start are the first report's and never change.
- An action and an arrival have an id too (`message_id`), unique in their
  table, so a copy is ignored.
- `POST /api/collect` answers what happened to each message: `stored`,
  `refused` (never will be) or `failed` (not this time). It says `stored` only
  of what is in the database. A request where everything failed answers 503.
  The three endpoints an older build uses answer 503 as well when they couldn't
  store.
- The server stores a listen before judging it: one of a set it doesn't know is
  kept, and whether it counts is decided when it is read.
- A time is sent on the phone's clock together with the moment of sending, and
  the server moves it to its own clock by the difference.
- What is refused, held back or fails is counted in `intake_problems` by day,
  kind and reason, with none of its content, and the admin's live block says
  how many times storing went wrong. It is a count of times, not of messages
  lost: a message held back is counted on each try.

Limits: 50 messages and 32 KB a request, 200 characters a text field, 24 hours
a listen, 20,000 new listens a UTC day and 1,000 of them of sets the server
doesn't know. A new listen over a ceiling is `failed`, not refused, so the
phone keeps it for another day.

On the phone, the total is the audio that played, measured from the position
of the audio element and bounded by the time that passed, so a stall, a seek or
a pause adds nothing. A report is written to the device's own storage (the
outbox) before it is sent, and deleted when the server names it as stored or
refused, when the server refuses the request that holds it alone, or once it
has been kept 30 days. Playing a set again within 5 minutes of the last moment it played
continues its listen, also after the app was closed; the segments of the older
way carry the same id, so both ways count the same listens while they are
compared.

## Alternatives considered

- **Keep adding pieces, and make each piece unique by an id.** A lost piece
  still leaves a hole for ever; with a total, the next report fills it.
- **One transaction for a whole request.** One message that fails would hold
  back all the others, again on every retry.
- **Refuse a listen of a set the server doesn't know**, as before. A set
  uploaded again under its old id was refused for five days that way (#221).
  Storing first means a mistake in the rule can be put right afterwards.
- **Count the day's new listens from `listens`.** It needs an index on a column
  every report updates, or a read of the whole day on each request.
  `intake_days` holds two counters instead.
- **A unique index on every `message_id`.** The indexes are partial
  (`WHERE message_id IS NOT NULL`), so a row from the older endpoints, which
  has none, isn't in them ([SQLite, partial indexes](https://sqlite.org/partialindex.html)).

## Consequences

- The phone can send a report as often as it likes. A copy costs a write and
  changes nothing.
- A listen's id links its reports and nothing else: it is new for each listen,
  so no two listens, and no listen and action, can be tied together.
- Still open: the endpoint is public and unsigned, as the older ones are. The
  ceilings bound how many new rows a day can add, not how many writes: a repeat
  of a stored id, new actions and the problem counts each write too. The
  database's daily writes are shared with ticket sales.
- The ceilings are approximate when two requests arrive at the same moment.
- Not seen on the real database: two reports of one listen arriving at once, and
  the written rows of a report (`meta.rows_written`). The tests run on SQLite,
  one statement after another.
- Nothing reads `listens` yet: the figures come from `plays` until the two
  counts have been compared for a week (#224).
- An app the phone kills with no event loses what it listened since its last
  write, up to 10 seconds. A device with no storage keeps nothing between
  visits.
- Not seen on a real phone: a locked phone playing for minutes, `keepalive` on
  a closing page in WebKit, and Background Sync.
