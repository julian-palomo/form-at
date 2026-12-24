# Glossary

One word for each of the app's own concepts. Issues, plans, tests, code names
and docs use these words, so the same thing is never called two names. A new
concept, or a sharper word for one, is added here in the same pull request
that brings it. Older docs and the decision records keep the words they were
written with.

Each entry gives the term, what the app shows for it where that differs (the
interface speaks in "System syntax", lowercase with underscores), what the
concept is, and the words not to use for it. A word still undecided is marked
open.

## The collective

**Night**: One party Form:at puts on, or co-organises, at a venue on a date.
Its own nights are numbered 001, 002 and on; a co-organised one, such as
Seafield Sound, has a name instead. In code it is an `Event`
(`packages/data/src/events.ts`), and its page is under `/events`. Its **short
name** (`shortName`) is what fits in a few characters: the number, `003`, or
initials and the year, `SS26`. The sets page's filter shows it.\
_Avoid_: party, gig, show (in code and issues).

**Next night**: The first night that hasn't ended (`getNextEvent`). On
`/events`, `next_transmission` heads every night still to come
(`getUpcomingEvents`) and `sequence_log` the past ones. A night becomes past by
its date, never by a hand-set status (`hasEnded`).\
_Avoid_: upcoming event, current event.

**Lineup**: The DJs who play a night, headliner first (`lineupIds`).\
_Avoid_: bill, roster.

**Flyer**: A night's poster image. **Home art** (`homeArt`) is the flyer's
artwork alone, which the home shows for the next night while its tickets are
on sale or while this device holds a ticket for it.\
_Avoid_: poster, banner.

**DJ**: Someone who plays at Form:at. A **resident** plays regularly and is
part of the collective; a **guest** is invited for a night. The DJ page lists
them apart (`system_architects` and `guest_operators`).\
_Avoid_: artist (that is a set's free-text credit), member.

## Sets and listening

**Set**: One DJ's recorded performance, about 90 minutes and 100 to 220MB,
usually from a night. In code it is a `MusicSet`.\
_Avoid_: mix, track, recording, episode (as names for the thing in code and
issues).

**Catalogue**: Every set the app knows: the live `sets` table merged over the
snapshot taken at build time (`mergeSets`); the live rows win and deleted sets
are dropped. It is **ready** when the boot fetch settled
and **confirmed** only when it succeeded; only a confirmed catalogue may
remove a saved set.\
_Avoid_: library (that is the saved sets), playlist.

**Saved set**: A set kept on the device to play with no signal. Saving
downloads it whole. The app shows `save_for_offline`, and the saved sets are
the `offline_library`.\
_Avoid_: downloaded, cached, offline set.

**Peaks**: The waveform drawn for a set. **Fine peaks** are the
ten-per-second version (`peaks-fine.bin`) the Story picker zooms into.\
_Avoid_: waveform data, amplitudes.

**Upload version**: The folder a set's files are uploaded under in R2,
`sets/{id}/{version}/`, never overwritten.\
_Avoid_: revision, build.

**CBR**: Constant bitrate: an MP3 whose frames all have the same length,
marked by LAME's `Info` tag. A Story finds its slice of a set by byte
offset, so it can only be made from a CBR set; `master-set process` writes
CBR, and the upload form warns about any other file.\
_Avoid_: fixed bitrate, constant rate.

## Sharing

**Space used**: The bytes the saved sets take on this device, summed from
what was stored for each. The app shows it as `424MB on this phone`. What the
browser estimates is left is a separate figure, shown as `about … free`.\
_Avoid_: storage, disk, library size.

**Tap place**: Where on the screen a share or a save was tapped: a set
`card` in a list, the `set-page`, or the full `player`. Stored with the tap
(`events.place`); it names a spot in the app, never a visitor.\
_Avoid_: origin, source (a **visit source** is where a visitor came from).

**Story**: The Instagram Story video the app makes from a slice of a set
(`video_story`).\
_Avoid_: clip, reel, snippet.

**DJ Story**: The Instagram Story image made for a DJ (`image_story`).\
_Avoid_: DJ card, profile image.

**Web and app**: The same site opened in a browser tab (web) or installed
on the home screen (app). Some features are app-only; `appContext.ts` tells
them apart.\
_Avoid_: PWA (as the name of one side), mobile, native.

**Listen**: One go at a set by one device. Playing the set again within 5
minutes of the last moment it played goes on with the same listen, whether it
was paused, another set played in between or the app was closed; later it is a
new one. Two pages playing the same set at once are two listens. Stored as one
`session_id` in `plays` and one row of `listens` with the same id; a row of
`plays` from before that column existed counts as its own listen, and a listen
stored before the 5 minutes were the rule ended whenever the set was loaded
again. It counts once it adds up to 20 seconds, on the day and in
the country it started in. Time listened is counted apart, in seconds, and
includes the listens too short to count.\
_Avoid_: play (for the count), stream.

**Segment**: One stretch of a listen, stored as one row of `plays`. A pause,
a change of set or a **checkpoint** ends it. Count listens, never segments.\
_Avoid_: play, chunk.

**Going on now**: A **listen** with a **segment** stored in the last three
minutes. It takes about two minutes to appear and stays up to three after it
stops.\
_Avoid_: active, online, live listener.

**Checkpoint**: Sending the time listened so far while a set plays, every two
minutes and when the page is hidden, so an app the phone closes loses little.\
_Avoid_: heartbeat, flush, ping.

**Report**: What a phone sends about a **listen** to `/api/collect`: the
listen's id, its whole state and its total so far, never the seconds since the
last one. The server keeps the largest total in the listen's one row of
`listens`, so a copy or a late report changes nothing. The total is audio
that played: nothing for a pause, a stall or a seek. No figure the site or
the admin shows reads `listens` yet; only `pnpm compare-listens` does.\
_Avoid_: beacon, ping, update, heartbeat.

**Action**: One thing done in the site that it counts, stored as one row of
`events`: a share, a save, an opening of the app and the others on the list in
`trackableEvents.ts`. Nothing links an action to a **listen** or to another
action.\
_Avoid_: event (for the thing done; `events` is the table), interaction.

**Outbox**: Where a device keeps the **reports** the server hasn't confirmed
(IndexedDB `outbox-v1`): one entry per listen, written before it is sent and
deleted when the server names it as stored or refused, when the server refuses the request that holds it alone, or after 30 days.\
_Avoid_: queue (that is the older beacon queue), buffer, cache.

**Intake problem**: One time `/api/collect` didn't store something, counted by
day, kind and reason in `intake_problems` with none of its content. `not_kept`
is a message the app's rules leave out. The other reasons are times storing
went wrong, which the admin adds up: a count of times, not of messages lost,
because what was held back may be stored on a later try.\
_Avoid_: error, dropped event, rejection.

**Leaving curve**: For one set, the share of its listens still going at
each tenth of the set, from where each listen ended (`plays.end_position`).
Drawn only once the set has 20 listens with a known end.\
_Avoid_: drop-off, retention, leaving minute.

**Visit**: One time someone comes to the site from outside it, counted by
Cloudflare Web Analytics with robots left out. The site identifies nobody, so the same
person coming twice is two visits.\
_Avoid_: visitor, user, session, person (for the count).

**Push**: A notification sent to a device that opted in (`notify_me`).\
_Avoid_: alert, message.

**Push open**: One tap on a push that loaded the site: an **arrival**
tagged `push`, counted for the latest push sent before it,
within 48 hours of that push or until the next push that carries the tag,
whichever comes first. A tap, not a person. It is not an **app
open**, which is the installed app being opened by any means (`app_launch`).\
_Avoid_: open (alone), click, read.

**Install offer**: One time installing was put in front of someone on the
site: the install button with the browser's prompt behind it, its how-to, or
the Story gate. A count of times, not of people. The window that asks to
install before saving a set is not counted as one.\
_Avoid_: install prompt (for the count), impression.

**Arrival**: One row of `visit_sources`: a landing on the site from outside
it, or through a tagged link. Opening the installed app with no tag and no
linking site writes no row. Robots are not filtered, so arrivals are a
guide to where people come from and never add up to the **visits**, which
are Cloudflare's count.\
_Avoid_: visit, hit, session (for a row of `visit_sources`).

**Visit source**: Where an **arrival** came from: its row of `visit_sources`
holds a **tag**, a **referrer host**, both or neither, and the part of the
site it landed on. The **tag** is the `ref` value on a link
to the site (`?ref=ig-bio`), put there by whoever posts the link or added by
the app to a link it builds; the official tags are `REF_TAGS` in
`packages/data/src/refTags.ts`. The **referrer host** is the host of the
site that linked here, never its path. With neither it is a **direct
arrival**: a typed address, a bookmark, a printed QR code without a tag
(not stored when it opens the installed app).\
_Avoid_: campaign, UTM, origin, channel (for the row); source tag, ref code
(for the tag); direct visit, organic (for a direct arrival).

**Tagged link**: A link to the site carrying a tag. Its **destination** is
the page it leads to; its **place** is where it is posted, one per tag a
person puts on a link. Admin's `links` page builds one, with its QR code.\
_Avoid_: tracking link, campaign link, short link.

## Tickets

**Ticket**: The right of one person to enter one night, with its own QR.
There is one ticket row per seat.\
_Avoid_: pass, entry, booking.

**Past ticket**: A ticket stored on the device whose night has ended
(`hasEnded`). The tickets tab keeps it in the `past nights` fold, without its
QR.\
_Avoid_: old ticket, expired ticket, used ticket.

**Order**: One purchase of one or more tickets of one tier, paid through
Stripe Checkout. It is `pending`, `paid`, `expired` or `refunded`; it becomes
`paid` only in the verified Stripe webhook.\
_Avoid_: purchase, transaction, booking.

**Tier**: A price band of a night with its own cap, such as 15 at £8. Tiers
sell in order; the **active tier** is the first with a free seat.\
_Avoid_: price level, phase, wave.

**On-sale day**: The day a night's tickets went on sale on the site
(`onSaleDay` on the night). The owner gives it; it is never worked out from
the first order. The admin's trend charts mark it with a dashed line; the period bar charts
write "on sale" beside it, and the legend names the night.\
_Avoid_: launch date, release, presale start, drop.

**Seat**: One place under a tier's cap. A seat is **held** by an order that is
paid, or pending and not yet expired; the hold lapses with the order.\
_Avoid_: slot, spot, reservation.

**Door**: The admin page used at the venue's entrance to let people in
(`/door`). **Check-in** is letting one ticket in, once: `checked_in`,
`already_used`, `other_night` (a ticket of another night, never let in) or
`not_valid`. The **door night** is the night the door works on: the soonest
one that hasn't ended, else the latest, picked from the calendar.\
_Avoid_: scan (that is how, not what), validation, entry.

**Door sale**: One person who pays at the door, by cash or card, counted on
`/door` next to the online buyers (`door_sales`). It is not a ticket, an
order or a check-in. Each sale keeps the **door price** it was made at; the
night's door price is set on the page (`door_settings`); the first one set
for a night creates its row.\
_Avoid_: walk-in ticket, cash ticket.

**Buyer**: One email among a night's paid orders, compared without case or
outer spaces. Two orders with one email are one buyer. It is a count, never a
list, and it says who paid, not who came.\
_Avoid_: customer, attendee, user.

**Repeat buyer**: A buyer of a night who also has a paid order for an earlier
night.\
_Avoid_: returning customer, regular, loyal.

**Came in**: What a person did who was let in at a night: a ticket of a paid
order checked in, or a door sale. The admin counts them per half hour at the
time of the scan or the tap. The Nights page asks "When did people arrive?",
and no name in the code uses that verb's noun, which is taken by **Arrival**.\
_Avoid_: arrival, entry, attendance, footfall.

## Motion

**Press feedback**: How a control answers a touch or a click the moment it's
pressed, before anything else happens (`usePress`): a bracket button's
brackets close in, an icon button or ▶ scales to 0.96, a card to 0.985, then
it springs back. `data-pressed` marks the press.\
_Avoid_: tap animation, click effect, active state.

**Nav cursor**: The bottom nav's `[ ]` around the active tab, gliding to the
tapped tab (`NavCursor`, `BracketCursor`).\
_Avoid_: tab indicator, underline.

**Page leave**: The old page fading out over 90 ms after a tap, as a copy laid
over the new page (`PageLeave`). Never on a swipe.\
_Avoid_: page exit, transition out.

**Block rise**: The new page's first blocks rising 8 px with a fade, one after
another, after a tap (`riseBlocks`). A swipe keeps its own slide.\
_Avoid_: stagger animation, page enter.

**Play ripple**: One gold ring growing out of ▶ or `play_latest` on the press
that starts the music (`useRipple`). Nothing moves while a set plays.\
_Avoid_: play pulse, wave.

**Pulse on view**: A buy button's two-cycle `border-pulse`, rerun each time
the button comes into view (`usePulseOnView`). It never loops.\
_Avoid_: attention pulse, glow.

**Wordmark entrance**: The wordmark switching on like an old monitor on the
first paint of a page load: a line across the middle, then the wordmark opens
out (`wordmark-on`). Never on in-app navigation.\
_Avoid_: logo animation, intro, splash.

**Interface sound**: One of the web's three short sounds, each a quiet double
of something already on screen (`UiSounds`, `utils/uiSounds.ts`): the
**tick** for changing section (the nav, the logo, a completed swipe), the
**key** for any other control a tap activates and the site answers, and the
chime of a set saved for offline. On by default, with no visible toggle: a
device opts out with `?sounds=off`, and `UI_SOUNDS_FOR_EVERYONE`
(`utils/uiSoundsFlag.ts`) is the kill switch for everyone. Silent
while a set plays, for whatever starts, stops or seeks the music, and for
links that leave the site.\
_Avoid_: sound effect, SFX, UI audio.

## Admin

**Admin**: The internal dashboard at `admin.formatglasgow.com`, behind
Cloudflare Access.\
_Avoid_: backoffice, CMS.

**Section**: One part of the admin, reached from its nav: **Overview** (what
is happening now and how things are going, at `/dashboard`), **Music** (the sets, `/sets`), **Nights**
(one night at a time: how it sold, who came in, the money and its orders, `/tickets`), **People** (whether the app is installed, push is turned on and the
app is opened again, with the earlier usage, growth and sets charts folded
below, `/people`), **Push** (`/notifications`), **Links** and **Door**. The names are the nav's; the addresses keep their earlier words.\
_Avoid_: tab, page (for a section), dashboard (for Overview).

**Shell**: The frame around every admin page: a sidebar on a desktop; on a
phone a top bar and, for an admin, a bottom bar whose **More** opens the
sections that don't fit in it. A door-only person gets the top bar alone.
