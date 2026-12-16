import type { AccessRole } from "~/utils/accessRole";

// The sections of the admin, in the order the shell shows them. The sidebar,
// the phone's bottom bar and its More sheet all draw from this one list.
// `group` sets the door apart from the rest; `phone` says whether a section
// sits in the bottom bar or behind More; `glyph` is its mark in the bar.
const SECTIONS = [
  { to: "/dashboard", label: "Overview", group: "main", phone: "bar", glyph: "◧" },
  { to: "/sets", label: "Music", group: "main", phone: "bar", glyph: "♫" },
  { to: "/tickets", label: "Nights", group: "main", phone: "bar", glyph: "◷" },
  { to: "/people", label: "People", group: "main", phone: "more", glyph: "" },
  { to: "/notifications", label: "Push", group: "main", phone: "more", glyph: "" },
  { to: "/links", label: "Links", group: "main", phone: "more", glyph: "" },
  { to: "/door", label: "Door", group: "door", phone: "bar", glyph: "⌗" },
] as const;

export type Section = (typeof SECTIONS)[number];

/** The sections a role sees: the door alone for a door-only person. */
export function sectionsFor(role: AccessRole): readonly Section[] {
  return role === "door" ? SECTIONS.filter((section) => section.to === "/door") : SECTIONS;
}

/** The section a path belongs to, if any. */
export function activeSection(pathname: string): Section | undefined {
  return SECTIONS.find((section) => pathname.startsWith(section.to));
}
