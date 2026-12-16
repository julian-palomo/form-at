import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RankBars } from "~/components/overview/RankBars";

describe("RankBars", () => {
  it("keeps the given order and writes each value beside its bar", () => {
    render(
      <RankBars
        label="steps"
        rows={[
          { label: "Small", value: 2, shown: "2" },
          { label: "Large", value: 8, shown: "8" },
        ]}
      />,
    );
    const rows = within(screen.getByRole("list", { name: "steps" })).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual(["Small2", "Large8"]);
    expect(rows[0]?.querySelector("[data-bar]")?.getAttribute("style")).toContain("25%");
    expect(rows[1]?.querySelector("[data-bar]")?.getAttribute("style")).toContain("100%");
  });

  it("draws no bar for a row that was not read, and says so in words", () => {
    render(
      <RankBars
        label="steps"
        rows={[
          { label: "Visits", value: null, shown: "not read" },
          { label: "Installed", value: 6, shown: "6" },
        ]}
      />,
    );
    const rows = within(screen.getByRole("list", { name: "steps" })).getAllByRole("listitem");
    expect(rows[0]?.textContent).toBe("Visitsnot read");
    expect(rows[0]?.querySelector("[data-bar]")).toBeNull();
    expect(rows[1]?.querySelector("[data-bar]")?.getAttribute("style")).toContain("100%");
  });
});
