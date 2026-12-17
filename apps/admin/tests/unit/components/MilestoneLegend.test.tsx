import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MilestoneLegend } from "~/components/MilestoneLegend";
import { MilestonesContext } from "~/components/MilestonesContext";
import type { Milestone } from "~/utils/milestones";

const show = (milestones: Milestone[]) =>
  render(
    <MilestonesContext value={milestones}>
      <MilestoneLegend />
    </MilestonesContext>,
  );

describe("MilestoneLegend", () => {
  it("names an on-sale day with its own glyph, its day and its night", () => {
    show([{ date: "2026-11-10", kind: "sale", label: "tickets on sale: form:at 004" }]);
    expect(screen.getByText(/10 Nov · tickets on sale: form:at 004/).textContent).toBe(
      "╍╍ 10 Nov · tickets on sale: form:at 004",
    );
  });

  it("gives a night and its on-sale day different glyphs", () => {
    show([
      { date: "2026-11-10", kind: "sale", label: "tickets on sale: form:at 004" },
      { date: "2026-12-05", kind: "event", label: "form:at 004" },
    ]);
    expect(screen.getByText(/5 Dec · form:at 004/).textContent).toBe("┅┅ 5 Dec · form:at 004");
  });

  it("shows nothing with no milestone", () => {
    const { container } = show([]);
    expect(container.textContent).toBe("");
  });
});
