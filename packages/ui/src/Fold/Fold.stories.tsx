import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { Fold } from "./Fold";

const meta = {
  title: "Fold",
  component: Fold,
  args: { open: false, children: null },
} satisfies Meta<typeof Fold>;

export default meta;
type Story = StoryObj<typeof meta>;

// A toggle above a fold, the way the sets page's filters and the tickets
// tab's past nights use it: the fold is shut until the toggle is pressed.
function WithToggle() {
  const [open, setOpen] = useState(false);
  return (
    <div className="text-grey font-mono">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        past nights
      </button>
      <Fold open={open}>
        <p>Form:at 004</p>
      </Fold>
    </div>
  );
}

export const Toggled: Story = {
  render: () => <WithToggle />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button"));
    await expect(canvas.getByText("Form:at 004")).toBeVisible();
  },
};
