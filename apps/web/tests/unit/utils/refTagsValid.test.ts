import { REF_TAGS } from "@form-at/data/refTags";
import { describe, expect, it } from "vitest";
import { parseRefTag } from "~/utils/visitSource";

// The list lives in packages/data; what the site accepts as a tag is decided
// here. A tag on the list that the site would drop would never be counted.
describe("the official tags", () => {
  it.each(REF_TAGS.map((t) => t.tag))("%s is stored as written", (tag) => {
    expect(parseRefTag(tag)).toBe(tag);
  });
});
