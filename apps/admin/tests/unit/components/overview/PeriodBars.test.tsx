import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { PeriodBars } from "~/components/overview/PeriodBars";
import type { Milestone } from "~/utils/milestones";
import { overviewPeriod } from "~/utils/period";

// Eight whole weeks, 19 Oct to 13 Dec 2026: 10 Nov is in the fourth.
const period = overviewPeriod(new Date("2026-12-16T12:00:00Z"));
const SALE: Milestone = { date: "2026-11-10", kind: "sale", label: "tickets on sale: form:at 004" };
const PUSH: Milestone = { date: "2026-11-11", kind: "push", label: "push: early birds" };

const show = (milestones: Milestone[]) =>
  render(
    <PeriodBars
      label="Visits each week"
      daily={period.days.map(() => 1)}
      days={period.days}
      granularity="weeks"
      describe={(visits) => `${visits} visits`}
      milestones={milestones}
    />,
  );

describe("PeriodBars and an on-sale day", () => {
  it("writes on sale on the chart, short, and not the whole label", () => {
    show([SALE]);
    expect(screen.getByText("on sale")).toBeTruthy();
    expect(screen.queryByText("tickets on sale: form:at 004")).toBeNull();
  });

  it("says whose tickets when the bar of that day is focused", async () => {
    const user = userEvent.setup();
    show([SALE]);
    const bars = within(screen.getByRole("group", { name: "Visits each week" })).getAllByRole(
      "button",
    );
    await user.hover(bars[3] as HTMLElement);
    expect(screen.getByRole("status").textContent).toContain("tickets on sale: form:at 004");
  });

  it("still writes nothing on the chart for a push", () => {
    show([PUSH]);
    expect(screen.queryByText(/early birds/)).toBeNull();
  });

  it("leaves a row above the chart for a label, and none when there is no label", () => {
    const { unmount } = show([SALE]);
    expect(screen.getByRole("group", { name: "Visits each week" }).className).toContain("mt-6");
    unmount();
    show([PUSH]);
    expect(screen.getByRole("group", { name: "Visits each week" }).className).toContain("mt-2");
  });
});
