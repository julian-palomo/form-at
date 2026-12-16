import { describe, expect, it } from "vitest";
import type { PushResult } from "~/data/push-opens";
import { listensText, pushAnswer, pushOpensText } from "~/utils/pushSentences";

const text = (parts: { text: string }[]) => parts.map((p) => p.text).join("");

const result = (over: Partial<PushResult> = {}): PushResult => ({
  sentAt: Date.parse("2026-12-20T10:20:00Z"),
  sentByEmail: "a@example.com",
  title: "New set",
  sentCount: 40,
  failedCount: 0,
  deadRemovedCount: 0,
  measure: "yes",
  open: false,
  hours: 48,
  pushOpens: 12,
  listensAfter: 9,
  listensBefore: 5,
  ...over,
});

describe("pushAnswer", () => {
  it("says more listens started after the last measured push", () => {
    expect(text(pushAnswer([result()]))).toBe(
      "The last push measured was opened 12 times, and it reached 40 devices. More listens started after it: 9 in the 48 hours after, against 5 in the 48 hours before.",
    );
  });

  it("says fewer", () => {
    expect(text(pushAnswer([result({ listensAfter: 3, pushOpens: 1, sentCount: 1 })]))).toBe(
      "The last push measured was opened 1 time, and it reached 1 device. Fewer listens started after it: 3 in the 48 hours after, against 5 in the 48 hours before.",
    );
  });

  it("says the same", () => {
    expect(text(pushAnswer([result({ listensAfter: 5 })]))).toContain(
      "As many listens started after it as before: 5 in each 48 hours.",
    );
  });

  it("skips a push still inside its hours and one that cannot be measured", () => {
    const answer = text(
      pushAnswer([
        result({ open: true, pushOpens: 1 }),
        result({ measure: "no-link", pushOpens: null }),
        result({ pushOpens: 7 }),
      ]),
    );
    expect(answer).toContain("opened 7 times");
  });

  it("says so when no push can be measured yet", () => {
    expect(text(pushAnswer([result({ measure: "untagged", pushOpens: null })]))).toBe(
      "No push can be measured yet. The next one shows here once its 48 hours are over.",
    );
    expect(text(pushAnswer([result({ open: true })]))).toBe(
      "The last push is still inside its 48 hours: 12 push opens so far.",
    );
  });

  it("says so when nothing was sent", () => {
    expect(text(pushAnswer([]))).toBe("No push sent yet.");
  });

  it("gives no figure when the results couldn't be read", () => {
    expect(text(pushAnswer(null))).toBe("Push results couldn't be read just now.");
  });
});

describe("pushOpensText", () => {
  it("gives the count, the devices and the share", () => {
    expect(pushOpensText(result())).toBe("12 push opens · 40 devices reached · 30%");
    expect(pushOpensText(result({ pushOpens: 1, sentCount: 1 }))).toBe(
      "1 push open · 1 device reached · 100%",
    );
  });

  it("leaves the share out when there are more push opens than devices", () => {
    expect(pushOpensText(result({ pushOpens: 50 }))).toBe("50 push opens · 40 devices reached");
  });

  it("says so far while the hours run", () => {
    expect(pushOpensText(result({ open: true }))).toBe(
      "12 push opens so far · 40 devices reached · 30%",
    );
  });

  it("says a push reached no device, with no share", () => {
    expect(pushOpensText(result({ sentCount: 0, pushOpens: 0 }))).toBe("Reached no device.");
    expect(pushOpensText(result({ sentCount: 0, pushOpens: 2 }))).toBe(
      "2 push opens · reached no device",
    );
  });

  it("gives the reason a push cannot be measured, never a 0", () => {
    const reason = (measure: PushResult["measure"]) =>
      pushOpensText(result({ measure, pushOpens: null }));
    expect(reason("no-link")).toBe(
      "Push opens not measured: sent without a link, before every push carried a tag.",
    );
    expect(reason("untagged")).toBe("Push opens not measured: sent before links were tagged.");
    expect(reason("outside-link")).toBe(
      "Push opens not measured: its link leads outside the site.",
    );
    expect(reason("other-tag")).toBe(
      "Push opens not measured: its link already carries another tag.",
    );
    expect(reason("same-hour")).toBe(
      "Push opens not measured: another push was sent within the hour.",
    );
  });
});

describe("listensText", () => {
  it("compares the listens after with those before", () => {
    expect(listensText(result())).toBe(
      "9 listens started in the 48 hours after · 5 in the 48 hours before",
    );
    expect(listensText(result({ listensAfter: 1, hours: 1, open: true }))).toBe(
      "1 listen started in the 1 hour after, so far · 5 in the 1 hour before",
    );
  });
});
