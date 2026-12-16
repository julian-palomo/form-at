import { djs } from "@form-at/data/djs";
import { events } from "@form-at/data/events";
import { REF_TAGS, type RefTagName, withRef } from "@form-at/data/refTags";
import { sets } from "@form-at/data/sets";

// What the links page offers: every page of the site a link can lead to, and
// every tag that is typed by hand. Built from the catalogue and the tag list,
// so a new event, set, DJ or tag appears here with no change to this file.

const SITE = "https://formatglasgow.com";

export type Destination = { path: string; label: string; group: string };

export function destinations(): Destination[] {
  return [
    { path: "/", label: "home", group: "pages" },
    { path: "/events", label: "events", group: "pages" },
    { path: "/sets", label: "sets", group: "pages" },
    { path: "/djs", label: "djs", group: "pages" },
    ...events.map((e) => ({ path: `/events/${e.id}`, label: e.title, group: "events" })),
    ...sets.map((s) => ({
      path: `/sets/${s.id}`,
      label: `${s.artist} @ ${s.title}`,
      group: "sets",
    })),
    ...djs.map((d) => ({ path: `/djs/${d.id}`, label: d.name, group: "djs" })),
  ];
}

/** The tags someone types: the app adds the others to its own links. */
export const HAND_TAGS = REF_TAGS.filter((t) => t.by === "hand");

export type HandTagName = (typeof HAND_TAGS)[number]["tag"];

/** The full address to post: the site, the page, and the tag for the place. */
export function taggedLink(path: string, tag: RefTagName): string {
  return withRef(`${SITE}${path}`, tag);
}
