import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LiveBlock } from "~/components/overview/LiveBlock";
import { type Live, fetchLive } from "~/data/live";
import { sampleLive } from "~/data/sample-overview";

vi.mock("~/data/live", async (original) => ({
  ...(await original<typeof import("~/data/live")>()),
  fetchLive: vi.fn(),
}));
const read = vi.mocked(fetchLive);
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const NOW = new Date("2026-12-23T12:00:00Z");
const live = (over: Partial<Live> = {}): Live => ({ ...sampleLive(NOW), ...over });
const tile = (label: string) => screen.getByText(label).parentElement?.textContent;

beforeEach(() => {
  vi.useFakeTimers();
  // The device's clock is an hour off the server's.
  vi.setSystemTime(NOW.getTime() + 3_600_000);
  read.mockReset();
});
afterEach(() => vi.useRealTimers());

it("shows today, this week and what is going on, by the server's clock", () => {
  render(<LiveBlock initial={live()} />);
  expect(screen.getByTestId("answer").textContent).toBe(
    "2 listens are going on now. The last one was stored 1 minute ago.",
  );
  expect(tile("Listens")).toBe("Listens6today31 since Monday");
  expect(tile("Time listened")).toBe("Time listened2.4 htoday11.8 h since Monday");
  expect(screen.getByText("71 min")).toBeTruthy();
});

it("takes in a new answer by itself, and says how long ago it read", async () => {
  read.mockResolvedValue(live({ arrivals: { today: 99, week: 100 } }));
  render(<LiveBlock initial={live()} />);
  await pass(12_000);
  expect(screen.getByText("live · read 12 seconds ago")).toBeTruthy();
  await pass(18_000);
  expect(tile("Arrivals")).toBe("Arrivals99today100 since Monday");
  expect(screen.getByText("live · read 0 seconds ago")).toBeTruthy();
});

it("keeps the last numbers when it can't update, and says they are old", async () => {
  read.mockRejectedValue(new Error("offline"));
  render(<LiveBlock initial={live()} />);
  await pass(180_000);
  expect(screen.getByText("couldn't update · read 3 minutes ago")).toBeTruthy();
  expect(tile("Listens")).toBe("Listens6today31 since Monday");
});

it("shows a dash, never a 0, for what was never read", () => {
  render(<LiveBlock initial={live({ arrivals: null, setsToday: null, now: null })} />);
  expect(tile("Arrivals")).toBe("Arrivals—today— since Monday");
  expect(screen.getByText("The sets couldn't be read.")).toBeTruthy();
  expect(screen.getByText("couldn't update")).toBeTruthy();
});

it("has words for a day with nothing and for no answer at all", () => {
  const { unmount } = render(<LiveBlock initial={live({ setsToday: [] })} />);
  expect(screen.getByText("No set has been listened to today.")).toBeTruthy();
  unmount();
  render(<LiveBlock initial={null} />);
  expect(screen.getByText("Today's numbers couldn't be read.")).toBeTruthy();
});

it("says nothing about storing when nothing went wrong", () => {
  render(<LiveBlock initial={live({ intakeProblems: 0 })} />);
  expect(screen.queryByText(/went wrong/)).toBeNull();
});

it("says how many times storing went wrong, once or several, and that it isn't a count of losses", () => {
  const { unmount } = render(<LiveBlock initial={live({ intakeProblems: 1 })} />);
  expect(
    screen.getByText(
      "Storing what the site was sent went wrong once in the last 7 days. It may have been stored on a later try.",
    ),
  ).toBeTruthy();
  unmount();
  render(<LiveBlock initial={live({ intakeProblems: 12 })} />);
  expect(screen.getByText(/went wrong 12 times in the last 7 days/)).toBeTruthy();
});

it("says so when it can't read whether storing went wrong", () => {
  render(<LiveBlock initial={live({ intakeProblems: null })} />);
  expect(screen.getByText("Whether storing went wrong couldn't be read.")).toBeTruthy();
});

it("says how long a listen takes to show, when a day starts and what the charts leave out", () => {
  render(<LiveBlock initial={live()} />);
  const note = screen.getByText(/This block updates by itself every 30 seconds/).textContent;
  expect(note).toMatch(/about two minutes to show/);
  expect(note).toMatch(/midnight UTC/);
  expect(note).toMatch(/this week is not in them/);
});
