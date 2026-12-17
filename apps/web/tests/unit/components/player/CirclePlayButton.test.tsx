import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CirclePlayButton } from "~/components/player/CirclePlayButton";

describe("CirclePlayButton", () => {
  it("a press sets data-pressed until release", async () => {
    const user = userEvent.setup();
    render(<CirclePlayButton isThisPlaying={false} onClick={vi.fn()} />);
    const play = screen.getByRole("button", { name: "Play set" });
    await user.pointer({ keys: "[MouseLeft>]", target: play });
    expect(play).toHaveAttribute("data-pressed");
    await user.pointer({ keys: "[/MouseLeft]", target: play });
    expect(play).not.toHaveAttribute("data-pressed");
  });

  it("a press that starts playback sends out one ripple", async () => {
    const user = userEvent.setup();
    const { container } = render(<CirclePlayButton isThisPlaying={false} onClick={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Play set" }));
    expect(container.querySelectorAll("[data-ripple]")).toHaveLength(1);
  });

  it("a press that pauses sends no ripple", async () => {
    const user = userEvent.setup();
    const { container } = render(<CirclePlayButton isThisPlaying onClick={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Pause set" }));
    expect(container.querySelectorAll("[data-ripple]")).toHaveLength(0);
  });
});
