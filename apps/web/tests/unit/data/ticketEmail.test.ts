// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  TICKET_EMAIL_FROM,
  TICKET_EMAIL_REPLY_TO,
  type TicketEmail,
  sendTicketEmail,
  ticketEmailContent,
} from "~/data/ticketEmail";

// The email's content and the request it becomes. Resend is a mocked fetch.

const EMAIL: TicketEmail = {
  to: "buyer@example.com",
  name: "Ada",
  eventTitle: "Form:at 004",
  date: "Sat 05.12",
  venue: "Stereo, City Centre, Glasgow",
  runtime: "23:00 — 04:00",
  tierName: "early",
  tickets: [
    { url: "https://formatglasgow.com/tickets/a.sig", seq: 0 },
    { url: "https://formatglasgow.com/tickets/b.sig", seq: 1 },
  ],
  idempotencyKey: "ticket-order-1",
};

describe("ticketEmailContent", () => {
  it("lists one labelled link per ticket, in text and HTML", () => {
    const { subject, text, html } = ticketEmailContent(EMAIL);
    expect(subject).toBe("your tickets for Form:at 004");
    expect(text).toContain("hi Ada,");
    expect(text).toContain("ticket 1 of 2: https://formatglasgow.com/tickets/a.sig");
    expect(text).toContain("ticket 2 of 2: https://formatglasgow.com/tickets/b.sig");
    expect(html).toContain('href="https://formatglasgow.com/tickets/b.sig"');
    expect(html).toContain("ticket 2 of 2");
  });

  it("carries the shared header and footer: wordmark, site and instagram", () => {
    const { text, html } = ticketEmailContent(EMAIL);
    expect(html).toContain('src="https://formatglasgow.com/email/wordmark.png"');
    expect(html).toContain('alt="Form:at"');
    expect(html).toContain('href="https://formatglasgow.com/?ref=email"');
    expect(html).toContain(">formatglasgow.com</a>");
    expect(html).toContain('href="https://www.instagram.com/form.at_glasgow/"');
    expect(html).toContain("reply to this email");
    expect(text).toContain("Form:at — Glasgow");
    expect(text.split("\n")).toContain("https://formatglasgow.com/?ref=email");
    expect(text).toContain("@form.at_glasgow");
  });

  it("never tags a ticket's own link", () => {
    const { text, html } = ticketEmailContent(EMAIL);
    for (const t of EMAIL.tickets) {
      expect(text).toContain(`: ${t.url}\n`);
      expect(html).toContain(`href="${t.url}"`);
    }
    expect(text.match(/[?&]ref=/g)).toHaveLength(1);
    expect(html.match(/[?&]ref=/g)).toHaveLength(1);
  });

  it("trims the name Stripe gave, and greets plainly without one", () => {
    expect(ticketEmailContent({ ...EMAIL, name: "Julian number one " }).text).toContain(
      "hi Julian number one,",
    );
    expect(ticketEmailContent({ ...EMAIL, name: "  " }).text).toContain("hi,\n");
    expect(ticketEmailContent({ ...EMAIL, name: null }).text).toContain("hi,\n");
  });

  it("speaks of one ticket for an order of one, and escapes HTML in the name", () => {
    const one = ticketEmailContent({
      ...EMAIL,
      name: "<b>Ada</b>",
      tickets: [EMAIL.tickets[0] as TicketEmail["tickets"][number]],
    });
    expect(one.subject).toBe("your ticket for Form:at 004");
    expect(one.text).toContain("your ticket: https://formatglasgow.com/tickets/a.sig");
    expect(one.html).toContain("hi &lt;b&gt;Ada&lt;/b&gt;,");
    expect(one.html).not.toContain("<b>Ada</b>");
  });
});

describe("sendTicketEmail", () => {
  it("posts to Resend with the key, the idempotency key and the sender", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ id: "email_1" }), { status: 200 }),
    );
    await sendTicketEmail("re_test", EMAIL, fetchImpl as unknown as typeof fetch);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer re_test");
    expect(headers.get("Idempotency-Key")).toBe("ticket-order-1");
    expect(JSON.parse(String(init.body))).toMatchObject({
      from: TICKET_EMAIL_FROM,
      reply_to: TICKET_EMAIL_REPLY_TO,
      to: ["buyer@example.com"],
      subject: "your tickets for Form:at 004",
    });
  });

  it("throws with the status on a refusal", async () => {
    const fetchImpl = vi.fn(async () => new Response('{"message":"invalid"}', { status: 422 }));
    await expect(
      sendTicketEmail("re_test", EMAIL, fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow(/Resend 422/);
  });
});
