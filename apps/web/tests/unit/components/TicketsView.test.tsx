import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TicketsView } from "~/routes/tickets/index";
import { useStore } from "~/store";

// `/tickets` below its title, drawn from the persisted store with the network
// gone: `fetch` throws on every call, the way it does with no signal. The
// recover form's server function is mocked; its behaviour has its own tests
// in tests/unit/data/tickets.test.ts.

const { recoverTickets, fetchTicketAvailability, startCheckout } = vi.hoisted(() => ({
  recoverTickets: vi.fn(),
  fetchTicketAvailability: vi.fn(),
  startCheckout: vi.fn(),
}));
vi.mock("~/data/tickets", () => ({ recoverTickets, fetchTicketAvailability, startCheckout }));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children, className }: { to: string; children: unknown; className?: string }) => (
    <a href={to} className={className}>
      {children as never}
    </a>
  ),
}));

const TOKEN_A = "aaaaaaaa-0000-4000-8000-000000000001.q1w2e3r4t5y6u7i8o9p0a1s2d3f4g5h6j7k8l9z0x1c";
const TOKEN_B = "aaaaaaaa-0000-4000-8000-000000000002.q1w2e3r4t5y6u7i8o9p0a1s2d3f4g5h6j7k8l9z0x1c";
const TOKEN_C = "aaaaaaaa-0000-4000-8000-000000000003.q1w2e3r4t5y6u7i8o9p0a1s2d3f4g5h6j7k8l9z0x1c";

const ON_SALE = {
  eventId: "format-004",
  active: { name: "early", pricePence: 800, maxQuantity: 10 },
};
const SOLD_OUT = { eventId: "format-004", active: null };

/** Noon the day after 004, when its night has ended and no night is announced. */
const AFTER_004 = new Date("2026-12-06T12:00:00Z");

const ticket004 = (token: string, seq = 0) => ({
  token,
  eventId: "format-004",
  tierName: "early",
  name: "Sam Reid",
  seq,
  quantity: 2,
  storedAt: 1,
});

const pastNightsToggle = () => screen.queryByRole("button", { name: /past nights/ });
const recoverButton = () => screen.queryByRole("button", { name: /send my tickets/i });

beforeEach(async () => {
  // A day before 004, so the real events.ts still has it as the next night.
  // Only Date is faked: the findBy* queries need real timers.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T12:00:00Z"));
  localStorage.clear();
  recoverTickets.mockReset();
  // Sales off by default, the way production answers before the sale opens.
  fetchTicketAvailability.mockReset().mockResolvedValue(null);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }),
  );
  useStore.setState({ tickets: {}, shareTarget: null });
  await useStore.persist.rehydrate();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("TicketsView", () => {
  it("shows the device's tickets with a QR each, offline, in seat order", async () => {
    useStore.getState().addTickets([
      {
        token: TOKEN_B,
        eventId: "format-004",
        tierName: "early",
        name: "Ada Buyer",
        seq: 1,
        quantity: 2,
        storedAt: 1,
      },
      {
        token: TOKEN_A,
        eventId: "format-004",
        tierName: "early",
        name: "Ada Buyer",
        seq: 0,
        quantity: 2,
        storedAt: 1,
      },
    ]);
    render(<TicketsView />);
    const qrs = await screen.findAllByRole("img", { name: "ticket QR code" });
    expect(qrs).toHaveLength(2);
    const labels = screen.getAllByText(/ticket \d of 2/).map((el) => el.textContent);
    expect(labels[0]).toContain("ticket 1 of 2");
    expect(labels[1]).toContain("ticket 2 of 2");
    expect(screen.getAllByText(/Form:at 004/)).toHaveLength(2);
    expect(screen.getAllByText(/Ada Buyer/)).toHaveLength(2);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("says the sale is coming while tickets can't be bought, without the recover form", async () => {
    render(<TicketsView />);
    expect(await screen.findByText(/tickets for 004 go on sale soon/)).toBeInTheDocument();
    expect(fetchTicketAvailability).toHaveBeenCalledWith({ data: "format-004" });
    expect(recoverButton()).not.toBeInTheDocument();
  });

  it("says no tickets are on sale when no night is announced, without the recover form", async () => {
    vi.setSystemTime(AFTER_004);
    render(<TicketsView />);
    expect(await screen.findByText(/no tickets on sale right now/)).toBeInTheDocument();
    expect(fetchTicketAvailability).not.toHaveBeenCalled();
    expect(recoverButton()).not.toBeInTheDocument();
  });

  it("shows the buy block and the recover form once the sale is open", async () => {
    fetchTicketAvailability.mockResolvedValue(ON_SALE);
    render(<TicketsView />);
    expect(await screen.findByRole("heading", { name: "›tickets for 004" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /buy ticket/ })).toBeInTheDocument();
    // The tab's answer is handed to the block, which doesn't ask again.
    expect(fetchTicketAvailability).toHaveBeenCalledTimes(1);
    expect(recoverButton()).toBeInTheDocument();
  });

  it("says sold out and keeps the recover form while every tier is full", async () => {
    fetchTicketAvailability.mockResolvedValue(SOLD_OUT);
    render(<TicketsView />);
    expect(await screen.findByText("sold out.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /buy ticket/ })).not.toBeInTheDocument();
    expect(recoverButton()).toBeInTheDocument();
  });

  it("keeps the recover form for a device holding a ticket for a night still to come", async () => {
    useStore.getState().addTickets([ticket004(TOKEN_A)]);
    render(<TicketsView />);
    expect(
      await screen.findByRole("button", { name: /show the QR code full screen/ }),
    ).toBeInTheDocument();
    expect(recoverButton()).toBeInTheDocument();
    expect(pastNightsToggle()).not.toBeInTheDocument();
  });

  it("folds an ended night's tickets away, shut and without a QR", async () => {
    vi.setSystemTime(AFTER_004);
    useStore.getState().addTickets([ticket004(TOKEN_A), ticket004(TOKEN_B, 1)]);
    render(<TicketsView />);
    const toggle = await screen.findByRole("button", { name: /past nights \(1\)/ });
    expect(screen.queryByRole("button", { name: /show the QR code full screen/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /send to a friend/ })).toBeNull();
    // With only past tickets, the top line still says where the sale stands.
    expect(screen.getByText(/no tickets on sale right now/)).toBeInTheDocument();
    expect(recoverButton()).not.toBeInTheDocument();

    const night = screen.getByText("Form:at 004").closest("[aria-hidden]");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(night).toHaveAttribute("inert");

    await userEvent.setup().click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(night).not.toHaveAttribute("inert");
    expect(screen.getByText("Sat 05.12.26 · Stereo")).toBeInTheDocument();
    expect(screen.getAllByText("Sam Reid · early")).toHaveLength(2);
  });

  it("covers a ticket sent to a friend and uncovers it on keep it", async () => {
    useStore.getState().addTickets([
      {
        token: TOKEN_A,
        eventId: "format-004",
        tierName: "early",
        name: null,
        seq: 0,
        quantity: 1,
        storedAt: 1,
      },
    ]);
    render(<TicketsView />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /send to a friend/ }));
    expect(useStore.getState().shareTarget).toMatchObject({ kind: "ticket", token: TOKEN_A });
    expect(screen.queryByTestId("ticket-sent-cover")).toBeNull();
    expect(screen.queryByText(/whoever scans it first gets in/)).toBeNull();

    // What ShareModal does once the link has left it.
    useStore.getState().markTicketSent(TOKEN_A);
    expect(await screen.findByTestId("ticket-sent-cover")).toHaveTextContent("sent to a friend");
    expect(screen.getByText(/whoever scans it first gets in/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /keep it/ }));
    expect(screen.queryByTestId("ticket-sent-cover")).toBeNull();
    expect(useStore.getState().tickets[TOKEN_A]?.sentAt).toBeNull();
  });

  it("fills the screen with the QR on tap and closes on the next tap", async () => {
    useStore.getState().addTickets([
      {
        token: TOKEN_A,
        eventId: "format-004",
        tierName: "early",
        name: null,
        seq: 0,
        quantity: 1,
        storedAt: 1,
      },
    ]);
    render(<TicketsView />);
    const user = userEvent.setup();
    const fullscreen = () => screen.queryByRole("dialog", { name: /ticket QR code, full screen/ });
    expect(fullscreen()).toBeNull();

    await user.click(await screen.findByRole("button", { name: /show the QR code full screen/ }));
    expect(fullscreen()).toHaveAttribute("open");
    expect(fullscreen()).toHaveTextContent("ticket · tap to close");

    await user.click(screen.getByRole("button", { name: /tap to close/ }));
    expect(fullscreen()).toBeNull();

    // A sent ticket's QR is covered, so it can't be enlarged either.
    useStore.getState().markTicketSent(TOKEN_A);
    expect(
      await screen.findByRole("button", { name: /show the QR code full screen/ }),
    ).toBeDisabled();
  });

  it("lists past nights latest first, each night's tickets in seat order", async () => {
    vi.setSystemTime(AFTER_004);
    useStore.getState().addTickets([
      { ...ticket004(TOKEN_A, 0), name: "Ana" },
      { ...ticket004(TOKEN_B, 1), name: "Ben" },
      { ...ticket004(TOKEN_C, 0), eventId: "format-003", name: "Cal", quantity: 1, storedAt: 0 },
    ]);
    render(<TicketsView />);
    await userEvent.setup().click(await screen.findByRole("button", { name: /past nights \(2\)/ }));
    const lines = screen.getAllByText(/^(Form:at \d+|\w+ · early)$/).map((el) => el.textContent);
    expect(lines).toEqual([
      "Form:at 004",
      "Ana · early",
      "Ben · early",
      "Form:at 003",
      "Cal · early",
    ]);
  });

  it("answers the recover form the same way whatever the server matched", async () => {
    fetchTicketAvailability.mockResolvedValue(ON_SALE);
    recoverTickets.mockResolvedValue({ status: "ok" });
    render(<TicketsView />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/email/), "someone@example.com");
    await user.click(screen.getByRole("button", { name: /send my tickets/i }));
    expect(recoverTickets).toHaveBeenCalledWith({ data: { email: "someone@example.com" } });
    // The buy block's ticket count is a status too, so the answer is found by its words.
    expect(await screen.findByText(/on their way again/)).toBeInTheDocument();
  });
});
