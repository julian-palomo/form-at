import { composeStories } from "@storybook/react-vite";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import * as stories from "./Button.stories";

const { Secondary, Fail, Primary, Disabled } = composeStories(stories);

beforeEach(() => {
  Secondary.args.onClick?.mockClear();
  Disabled.args.onClick?.mockClear();
});

describe("Button", () => {
  it("secondary variant wraps its label in gold brackets", () => {
    render(<Secondary />);
    expect(screen.getByText("[")).toHaveClass("text-gold");
  });

  it("fail variant wraps its label in red brackets", () => {
    render(<Fail />);
    expect(screen.getByText("[")).toHaveClass("text-red-400");
  });

  it("primary variant renders children raw, with no brackets", () => {
    render(<Primary />);
    expect(screen.queryByText("[")).not.toBeInTheDocument();
    expect(screen.getByText("play_set")).toBeInTheDocument();
  });

  it("fires onClick when clicked", async () => {
    render(<Secondary />);
    await userEvent.setup().click(screen.getByRole("button"));
    expect(Secondary.args.onClick).toHaveBeenCalledTimes(1);
  });

  it("does not fire onClick when disabled", async () => {
    render(<Disabled />);
    await userEvent.setup().click(screen.getByRole("button"));
    expect(Disabled.args.onClick).not.toHaveBeenCalled();
  });

  it("a press sets data-pressed until release, by pointer and by Space", async () => {
    const user = userEvent.setup();
    render(<Secondary />);
    const button = screen.getByRole("button");
    await user.pointer({ keys: "[MouseLeft>]", target: button });
    expect(button).toHaveAttribute("data-pressed");
    await user.pointer({ keys: "[/MouseLeft]", target: button });
    expect(button).not.toHaveAttribute("data-pressed");

    button.focus();
    await user.keyboard("[Space>]");
    expect(button).toHaveAttribute("data-pressed");
    await user.keyboard("[/Space]");
    expect(button).not.toHaveAttribute("data-pressed");
  });

  it("a press ends when the pointer leaves the button", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Secondary />
        <p>elsewhere</p>
      </>,
    );
    const button = screen.getByRole("button");
    await user.pointer({ keys: "[MouseLeft>]", target: button });
    expect(button).toHaveAttribute("data-pressed");
    await user.pointer({ target: screen.getByText("elsewhere") });
    expect(button).not.toHaveAttribute("data-pressed");
  });

  it("a keyboard press ends when focus leaves the button, with no keyup", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Secondary />
        <input aria-label="elsewhere" />
      </>,
    );
    const button = screen.getByRole("button");
    button.focus();
    await user.keyboard("[Enter>]");
    expect(button).toHaveAttribute("data-pressed");
    // A dialog opened by the press takes focus; the keyup lands elsewhere.
    act(() => screen.getByRole("textbox", { name: "elsewhere" }).focus());
    expect(button).not.toHaveAttribute("data-pressed");
  });
});
