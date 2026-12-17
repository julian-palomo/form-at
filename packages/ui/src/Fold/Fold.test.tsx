import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Fold } from "./Fold";
import * as stories from "./Fold.stories";

const { Toggled } = composeStories(stories);

// The content sits in the wrapper Fold draws around it.
const contentOf = (text: string) => screen.getByText(text).parentElement as HTMLElement;

describe("Fold", () => {
  it("keeps shut content out of the tab order and the accessibility tree", () => {
    render(
      <Fold open={false}>
        <p>inside</p>
      </Fold>,
    );
    const content = contentOf("inside");
    expect(content).toHaveAttribute("inert");
    expect(content).toHaveAttribute("aria-hidden", "true");
  });

  it("gives open content back to the tab order and the accessibility tree", () => {
    render(
      <Fold open>
        <p>inside</p>
      </Fold>,
    );
    const content = contentOf("inside");
    expect(content).not.toHaveAttribute("inert");
    expect(content).toHaveAttribute("aria-hidden", "false");
  });

  it("opens when its toggle is pressed", async () => {
    render(<Toggled />);
    expect(contentOf("Form:at 004")).toHaveAttribute("inert");
    await userEvent.setup().click(screen.getByRole("button", { name: "past nights" }));
    expect(contentOf("Form:at 004")).not.toHaveAttribute("inert");
  });
});
