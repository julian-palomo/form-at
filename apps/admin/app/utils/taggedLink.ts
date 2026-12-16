import { djs } from "@form-at/data/djs";
import { events } from "@form-at/data/events";
import { REF_TAGS, type RefTagName, withRef } from "@form-at/data/refTags";
import { sets } from "@form-at/data/sets";
import { encode } from "uqr";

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

type HandTag = Extract<(typeof REF_TAGS)[number], { by: "hand" }>;

/** The tags a person puts on a link: the app adds the others to its own links. */
export const HAND_TAGS = REF_TAGS.filter((t): t is HandTag => t.by === "hand");

export type HandTagName = HandTag["tag"];

/** The hand tag with this name, or undefined: narrows a form value. */
export function handTag(name: string): HandTag | undefined {
  return HAND_TAGS.find((t) => t.tag === name);
}

/** The full address to post: the site, the page, and the tag for the place. */
export function taggedLink(path: string, tag: RefTagName): string {
  return withRef(`${SITE}${path}`, tag);
}

// The quiet zone the QR spec asks for, in modules.
const QUIET_ZONE = 4;
// The size written on the file, in pixels per module. An SVG scales to any
// size; a program that opens one with no size has nothing to start from.
const SVG_MODULE_PX = 16;

/** The dark modules of the QR of `value` as one SVG path, and its width in modules. */
export function qrPath(value: string): { size: number; path: string } {
  // Error correction M: a printed code keeps reading with a scratch or a fold.
  const qr = encode(value, { ecc: "M", border: QUIET_ZONE });
  const path = qr.data
    .map((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")).join(""))
    .join("");
  return { size: qr.size, path };
}

/** The QR of `value` as an SVG file of its own: black modules on white. */
export function qrSvg(value: string): string {
  const { size, path } = qrPath(value);
  const px = size * SVG_MODULE_PX;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}
