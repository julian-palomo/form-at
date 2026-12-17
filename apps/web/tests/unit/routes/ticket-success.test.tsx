import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderView } from "~/data/tickets";
import { OrderState } from "~/routes/tickets/success";
import { useStore } from "~/store";

// The page Stripe returns to, for a paid order: the celebration plays the
// first time this device sees the order paid, is remembered per checkout
// session in the persisted store, and never replays; the tickets are drawn
// in their frames regardless.

// One router for every render, so the calls to `invalidate` can be counted.
const router = vi.hoisted(() => ({ invalidate: vi.fn() }));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useRouter: () => router,
  Link: ({ to, children }: { to: string; children: unknown }) => (
    <a href={to}>{children as never}</a>
  ),
}));

const TOKEN = "aaaaaaaa-0000-4000-8000-000000000001.q1w2e3r4t5y6u7i8o9p0a1s2d3f4g5h6j7k8l9z0x1c";

const paid: OrderView = {
  status: "paid",
  eventId: "format-004",
  eventTitle: "Form:at 004",
  date: "Sat 05.12",
  venue: "Stereo",
  tierName: "early",
  quantity: 1,
  amountPence: 800,
  name: "Ada",
  tickets: [{ token: TOKEN, seq: 0 }],
};

beforeEach(async () => {
  router.invalidate.mockClear();
  localStorage.clear();
  useStore.setState({ tickets: {}, celebratedOrders: [] });
  await useStore.persist.rehydrate();
});

describe("ticket success page", () => {
  it("celebrates a paid order once per checkout session and remembers it", async () => {
    const first = render(<OrderState order={paid} sessionId="cs_test_a" />);
    expect(await screen.findByTestId("celebration")).toBeInTheDocument();
    expect(screen.getByText("ticket")).toBeInTheDocument();
    expect(useStore.getState().celebratedOrders).toEqual(["cs_test_a"]);
    expect(localStorage.getItem("format-player")).toContain("cs_test_a");
    first.unmount();

    render(<OrderState order={paid} sessionId="cs_test_a" />);
    await screen.findByRole("img", { name: "ticket QR code" });
    expect(screen.queryByTestId("celebration")).not.toBeInTheDocument();
  });

  it("celebrates a different order on the same device", async () => {
    useStore.getState().markCelebrated("cs_test_a");
    render(<OrderState order={paid} sessionId="cs_test_b" />);
    expect(await screen.findByTestId("celebration")).toBeInTheDocument();
    expect(useStore.getState().celebratedOrders).toEqual(["cs_test_a", "cs_test_b"]);
  });

  it("celebrates nothing while the order is still pending", async () => {
    render(
      <OrderState order={{ ...paid, status: "pending", tickets: [] }} sessionId="cs_test_c" />,
    );
    expect(await screen.findByText(/confirming/)).toBeInTheDocument();
    expect(screen.queryByTestId("celebration")).not.toBeInTheDocument();
    expect(useStore.getState().celebratedOrders).toEqual([]);
  });
});

describe("ticket success page while the payment is confirming", () => {
  const pending: OrderView = { ...paid, status: "pending", tickets: [] };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks again every 3 seconds without a tap, at most 10 times", () => {
    render(<OrderState order={pending} sessionId="cs_test_p" />);
    expect(router.invalidate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(3000);
    expect(router.invalidate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(router.invalidate).toHaveBeenCalledTimes(10);
  });

  it("stops asking when the page closes", () => {
    const view = render(<OrderState order={pending} sessionId="cs_test_p" />);
    vi.advanceTimersByTime(3000);
    view.unmount();
    vi.advanceTimersByTime(30_000);
    expect(router.invalidate).toHaveBeenCalledTimes(1);
  });

  it("never asks again for a paid order", () => {
    render(<OrderState order={paid} sessionId="cs_test_q" />);
    vi.advanceTimersByTime(60_000);
    expect(router.invalidate).not.toHaveBeenCalled();
  });
});
