import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { usePulseOnView } from "../usePulseOnView/usePulseOnView";
import { Button } from "./Button";

const meta = {
  title: "Button",
  component: Button,
  args: { onClick: fn() },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Secondary: Story = {
  args: { variant: "secondary", children: "save_for_offline" },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button"));
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};

export const Fail: Story = {
  args: { variant: "fail", children: "cancel_download" },
};

export const Primary: Story = {
  args: { variant: "primary", children: "play_set" },
};

export const Disabled: Story = {
  args: { variant: "secondary", children: "unavailable", disabled: true },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button"));
    await expect(args.onClick).not.toHaveBeenCalled();
  },
};

function PulseOnViewDemo() {
  const view = usePulseOnView<HTMLButtonElement>();
  return (
    <div className="h-80 overflow-y-auto border border-grey/20 p-4">
      <p className="t-body h-[120vh]">scroll down to the buy button, then away and back</p>
      <Button variant="primary" ref={view.ref} pulse={view.inView}>
        buy ticket · £12.00
      </Button>
      <p className="t-body h-[120vh]" />
    </div>
  );
}

/** The buy button's pulse on view: two cycles each time it scrolls into view. */
export const PulseOnView: Story = {
  args: { variant: "primary", children: "buy ticket" },
  render: () => <PulseOnViewDemo />,
};
