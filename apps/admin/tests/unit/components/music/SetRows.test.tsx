import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { SetRows } from "~/components/music/SetRows";

const row = { setId: "a", name: "hubey · Form:at 002", saves: 0, reach: null };

it("tells a set nobody opened from one only heard for a few seconds", () => {
  const { rerender } = render(<SetRows rows={[{ ...row, seconds: 0, listens: 0 }]} />);
  expect(screen.getByText("not listened to in the last 4 weeks")).toBeInTheDocument();

  rerender(<SetRows rows={[{ ...row, seconds: 40, listens: 0 }]} />);
  expect(screen.getByText("no listen reached 20 seconds in the last 4 weeks")).toBeInTheDocument();
});
