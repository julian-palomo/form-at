import type { SetStats } from "@form-at/data/set-stats";
import { sets } from "@form-at/data/sets";
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SetFigures } from "~/components/sets/SetFigures";

const set = sets[0];
if (!set) throw new Error("test needs a set in the catalogue");
const stats: SetStats = {
  playCount: 41,
  totalSeconds: 3600,
  avgSeconds: 88,
  countryCount: 2,
  firstPlay: 1,
  lastPlay: 2,
  topCountries: ["gb"],
  weeklyPlays: [1, 2],
};

afterEach(() => vi.unstubAllGlobals());

it("shows a set's new figures when they arrive", async () => {
  const fetchMock = vi.fn(async (_path: string) => Response.json({ ...stats, playCount: 42 }));
  vi.stubGlobal("fetch", fetchMock);
  render(<SetFigures set={set} initial={stats} status="[ ready ]" />);
  expect(screen.getByText("41")).toBeInTheDocument();
  expect(await screen.findByText("42")).toBeInTheDocument();
  expect(fetchMock.mock.calls[0]?.[0]).toBe(`/api/figures?set=${set.id}`);
});

it("keeps the set's properties, with no figures, when it has none", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const { container } = render(<SetFigures set={set} initial={null} status="[ ready ]" />);
  await act(async () => {});
  expect(container).toHaveTextContent("[ ready ]");
  expect(container).not.toHaveTextContent("broadcast_metrics");
  expect(fetchMock).not.toHaveBeenCalled();
});
