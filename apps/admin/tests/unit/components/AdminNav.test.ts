import { describe, expect, it } from "vitest";
import { navLinksFor } from "~/components/AdminNav";

describe("navLinksFor", () => {
  it("gives an admin every section", () => {
    expect(navLinksFor("admin").map((l) => l.label)).toEqual([
      "dashboard",
      "notifications",
      "sets",
      "door",
      "tickets",
      "links",
    ]);
  });

  it("gives a door-only person the door alone", () => {
    expect(navLinksFor("door").map((l) => l.to)).toEqual(["/door"]);
  });
});
