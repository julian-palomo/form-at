import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { OverviewPage } from "~/components/overview/OverviewPage";
import type { Overview } from "~/data/overview";
import { sampleLive, sampleOverview } from "~/data/sample-overview";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

const NOW = new Date("2026-12-16T12:00:00Z");
const sample = () => sampleOverview(NOW);
const live = () => sampleLive(NOW);
const chart = (name: string) => screen.getByRole("group", { name });
const bars = (name: string) => within(chart(name)).getAllByRole("button");
const sentences = () => screen.getAllByTestId("answer").map((p) => p.textContent);

describe("OverviewPage", () => {
  it("opens with now, asks the five questions and says the period", () => {
    render(<OverviewPage live={live()} overview={sample()} />);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "What is happening now?",
      "Are we growing?",
      "Is the music being listened to?",
      "Are people coming?",
      "What do people like most?",
      "How did the last night go?",
    ]);
    expect(screen.getByText(/19 Oct to 13 Dec/)).toBeTruthy();
    expect(screen.getByText("sample data")).toBeTruthy();
  });

  it("draws eight weeks, and 56 days after the switch, with the same sentences", async () => {
    const user = userEvent.setup();
    render(<OverviewPage live={live()} overview={sample()} />);
    const before = sentences();
    expect(bars("Hours listened each week")).toHaveLength(8);
    expect(bars("Visits each week")).toHaveLength(8);
    expect(screen.getByRole("button", { name: "weeks" }).getAttribute("aria-pressed")).toBe("true");

    await user.click(screen.getByRole("button", { name: "days" }));
    expect(bars("Hours listened each day")).toHaveLength(56);
    expect(bars("Visits each day")).toHaveLength(56);
    expect(screen.getByRole("button", { name: "days" }).getAttribute("aria-pressed")).toBe("true");
    expect(sentences()).toEqual(before);
  });

  it("draws a day that was not read as a gap, never as a bar of 0", async () => {
    const user = userEvent.setup();
    render(<OverviewPage live={live()} overview={sample()} />);
    await user.click(screen.getByRole("button", { name: "days" }));
    const gaps = bars("Visits each day").filter((bar) => bar.dataset.state === "gap");
    expect(gaps).toHaveLength(2);
    expect(gaps[0]?.getAttribute("aria-label")).toBe("28 Oct: not read");
    expect(gaps[0]?.querySelector("[data-fill]")).toBeNull();
  });

  it("marks a week with a day missing as incomplete and says how many days were read", () => {
    render(<OverviewPage live={live()} overview={sample()} />);
    const incomplete = bars("Visits each week").filter((bar) => bar.dataset.state === "incomplete");
    expect(incomplete).toHaveLength(1);
    expect(incomplete[0]?.getAttribute("aria-label")).toMatch(
      /^week of 26 Oct: \d+ visits, incomplete, 5 of 7 days read$/,
    );
  });

  it("leaves out the last night while no night has ended", () => {
    render(<OverviewPage live={live()} overview={{ ...sample(), lastNight: undefined }} />);
    expect(screen.queryByRole("heading", { name: "How did the last night go?" })).toBeNull();
  });

  it("asks how the last night went when one has ended", () => {
    render(<OverviewPage live={live()} overview={sample()} />);
    expect(screen.getByRole("heading", { name: "How did the last night go?" })).toBeInTheDocument();
  });

  it("shows a bar's number under the chart when it is focused", async () => {
    const user = userEvent.setup();
    render(<OverviewPage live={live()} overview={sample()} />);
    const last = bars("Hours listened each week")[7];
    if (!last) throw new Error("no eighth bar");
    await user.hover(last);
    expect(within(chart("Hours listened each week")).getByRole("status").textContent).toBe(
      "week of 7 Dec: 8.6 hours",
    );
  });

  it("shows a block that couldn't be read as unavailable, with no 0, and keeps the rest", () => {
    const overview: Overview = { ...sample(), appOpens: null, listening: null, push: null };
    render(<OverviewPage live={live()} overview={overview} />);
    const opens = screen.getByTestId("tile-Opens of the installed app");
    expect(opens.textContent).toContain("couldn't read it");
    expect(opens.textContent).not.toMatch(/\d/);
    expect(screen.getByTestId("tile-Devices that get our push").textContent).not.toMatch(/\d/);
    expect(sentences()).toContain("The listening numbers couldn't be read just now.");
    expect(screen.queryByRole("group", { name: "Hours listened each week" })).toBeNull();
    expect(bars("Visits each week")).toHaveLength(8);
  });

  it("gives the growth tiles their change against the four weeks before", () => {
    render(<OverviewPage live={live()} overview={sample()} />);
    const push = screen.getByTestId("tile-Devices that get our push");
    expect(push.textContent).toContain("17");
    expect(push.textContent).toContain("+5");
    expect(push.textContent).toContain("was 12");
    const music = screen.getByTestId("tile-Music listened");
    expect(music.textContent).toContain("7.8 h");
    expect(music.textContent).toContain("+67%");
  });

  it("says the visits can't be compared while part of the period is not covered", () => {
    render(<OverviewPage live={live()} overview={sample()} />);
    expect(sentences().some((s) => s?.includes("2 days of the period could not be read"))).toBe(
      true,
    );
    const visits = screen.getByTestId("tile-Visits to the site");
    expect(visits.textContent).not.toContain("%");
  });

  it("lists where arrivals come from, with its line and the so-far caption", () => {
    render(<OverviewPage live={live()} overview={sample()} />);
    const list = screen.getByRole("list", { name: "where arrivals come from" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows[0]?.textContent).toContain("Instagram bio");
    expect(rows[0]?.textContent).toContain("14");
    expect(screen.getByTestId("sources-line").textContent).toBe(
      "Most arrivals come from Instagram bio, then Direct.",
    );
    expect(screen.getByText(/so far, since 16 Dec · not a whole week yet/)).toBeTruthy();
  });

  it("says since when, or the last 4 weeks, once whole weeks are counted", () => {
    const base = sample();
    if (!base.visitSources) throw new Error("sample has no visit sources");
    const { rerender } = render(
      <OverviewPage
        live={live()}
        overview={{ ...base, visitSources: { ...base.visitSources, kind: "since" } }}
      />,
    );
    expect(screen.getByText(/since 16 Dec$/)).toBeTruthy();
    rerender(
      <OverviewPage
        live={live()}
        overview={{ ...base, visitSources: { ...base.visitSources, kind: "whole" } }}
      />,
    );
    expect(screen.getByText("Where they come from · last 4 weeks")).toBeTruthy();
  });

  it("shows the sources as unavailable when their read failed, and keeps the visits chart", () => {
    render(<OverviewPage live={live()} overview={{ ...sample(), visitSources: null }} />);
    expect(screen.queryByRole("list", { name: "where arrivals come from" })).toBeNull();
    expect(screen.getByTestId("sources-line").textContent).toBe(
      "Where arrivals come from couldn't be read just now.",
    );
    expect(bars("Visits each week")).toHaveLength(8);
  });

  it("says there are no arrivals yet with no list and no 0", () => {
    render(
      <OverviewPage
        live={live()}
        overview={{ ...sample(), visitSources: { sources: [], kind: "soFar", sinceDay: null } }}
      />,
    );
    expect(screen.queryByRole("list", { name: "where arrivals come from" })).toBeNull();
    expect(screen.getByTestId("sources-line").textContent).toBe("No arrivals counted yet.");
  });

  it("tells a deployment with no data from an empty one", () => {
    render(<OverviewPage live={live()} overview={null} />);
    expect(screen.getByText(/isn't reachable/)).toBeTruthy();
  });
});
