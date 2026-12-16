import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { motion } from "../tokens";
import { useRipple } from "./Ripple";

function Play() {
  const ripple = useRipple("round");
  return (
    <button type="button" className="relative" onClick={ripple.trigger}>
      play
      {ripple.rings}
    </button>
  );
}

afterEach(() => vi.useRealTimers());

describe("useRipple", () => {
  it("adds one ring per press and removes it after rippleMs", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { container } = render(<Play />);
    await user.click(screen.getByRole("button"));
    const rings = container.querySelectorAll("[data-ripple]");
    expect(rings).toHaveLength(1);
    act(() => vi.advanceTimersByTime(motion.rippleMs));
    expect(container.querySelectorAll("[data-ripple]")).toHaveLength(0);
  });
});
