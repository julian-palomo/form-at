// The official tags for tagged links: the `ref` value on a link to the site
// (`?ref=ig-bio`), which the site stores as a visit source. One tag per place
// a link is posted, so "where do visitors come from" has clean answers. The
// site stores any valid tag; this list is what the collective and the app
// use, and the only place the code that builds a link takes a tag from.
//
// `by` says who puts the tag on the link: `hand` is put there by whoever
// posts the link, `app` is added by the code that builds the link.

export type RefTag = {
  tag: string;
  /** A short name for the place, for a list or a chart. */
  label: string;
  /** Where a link with this tag is posted. */
  where: string;
  by: "hand" | "app";
};

export const REF_TAGS = [
  {
    tag: "ig-bio",
    label: "Instagram bio",
    where: "The link in the Instagram profile.",
    by: "hand",
  },
  {
    tag: "ig-story",
    label: "Instagram Story",
    where: "The link sticker on a Story the collective posts itself.",
    by: "hand",
  },
  { tag: "ig-ad", label: "Instagram ad", where: "The button of a paid Instagram ad.", by: "hand" },
  {
    tag: "ig-dm",
    label: "Instagram message",
    where: "A link sent in an Instagram direct message.",
    by: "hand",
  },
  {
    tag: "wa-community",
    label: "WhatsApp community",
    where: "An announcement in the collective's WhatsApp community.",
    by: "hand",
  },
  {
    tag: "wa-ravers",
    label: "Glasgow Ravers",
    where: "A post in the Glasgow Ravers WhatsApp group.",
    by: "hand",
  },
  {
    tag: "wa-friends",
    label: "WhatsApp friends",
    where: "A link sent to friends' WhatsApp groups and chats.",
    by: "hand",
  },
  {
    tag: "ra",
    label: "Resident Advisor",
    where: "The promotional links of the event's Resident Advisor page.",
    by: "hand",
  },
  { tag: "qr-poster", label: "Poster QR", where: "The QR code printed on a poster.", by: "hand" },
  {
    tag: "qr-sticker",
    label: "Sticker QR",
    where: "The QR code printed on a sticker.",
    by: "hand",
  },
  { tag: "dj-julz", label: "Julz Lever", where: "A link Julz Lever posts as a DJ.", by: "hand" },
  { tag: "dj-hubey", label: "hubey", where: "A link hubey posts as a DJ.", by: "hand" },
  { tag: "dj-til", label: "t.i.l.", where: "A link t.i.l. posts as a DJ.", by: "hand" },
  {
    tag: "share-copy",
    label: "Shared: copied link",
    where: "The share modal's copy_link and copy @ buttons.",
    by: "app",
  },
  {
    tag: "share-apps",
    label: "Shared: apps",
    where: "The share modal's apps button, which opens the device's share sheet.",
    by: "app",
  },
  {
    tag: "share-wa",
    label: "Shared: WhatsApp",
    where: "The share modal's whatsapp button.",
    by: "app",
  },
  {
    tag: "share-tg",
    label: "Shared: Telegram",
    where: "The share modal's telegram button.",
    by: "app",
  },
  {
    tag: "dj-story",
    label: "DJ Story",
    where: "The DJ page link copied for the link sticker of a DJ Story image.",
    by: "app",
  },
  {
    tag: "story",
    label: "Set Story",
    where: "The set link copied for the link sticker of a Story video.",
    by: "app",
  },
  { tag: "email", label: "Ticket email", where: "The site link in the ticket email.", by: "app" },
  { tag: "push", label: "Push", where: "The link a push opens.", by: "app" },
  {
    tag: "calendar",
    label: "Calendar",
    where: "The event link inside a downloaded calendar file.",
    by: "app",
  },
] as const satisfies readonly RefTag[];

export type RefTagName = (typeof REF_TAGS)[number]["tag"];

const HAS_REF = /[?&]ref=/;

/**
 * `url` with `ref=<tag>` added to its query, before any `#fragment`. Works on
 * a full address and on a path inside the site, and keeps the query already
 * there. An address that already carries a `ref` is returned as it is: the
 * first tag says where the link was posted.
 */
export function withRef(url: string, tag: RefTagName): string {
  const hashAt = url.indexOf("#");
  const base = hashAt === -1 ? url : url.slice(0, hashAt);
  const fragment = hashAt === -1 ? "" : url.slice(hashAt);
  if (HAS_REF.test(base)) return url;
  return `${base}${base.includes("?") ? "&" : "?"}ref=${tag}${fragment}`;
}
