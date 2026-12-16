import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PushResults } from "~/components/push/PushResults";
import { samplePushResults } from "~/data/sample-push";
import { PUSH_HOW_TO_READ } from "~/utils/pushSentences";

const NOW = new Date("2026-12-30T12:00:00Z");

describe("PushResults", () => {
  it("asks the question, answers it and explains how to read it", () => {
    render(<PushResults results={samplePushResults(NOW)} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      "Do pushes bring people back?",
    );
    expect(screen.getByTestId("answer").textContent).toContain("The last push measured");
    expect(screen.getByText(PUSH_HOW_TO_READ)).toBeInTheDocument();
  });

  it("lists each push with its push opens, its listens and who sent it", () => {
    const results = samplePushResults(NOW);
    render(<PushResults results={results} />);
    const rows = within(screen.getByRole("list", { name: "recent pushes" })).getAllByRole(
      "listitem",
    );
    expect(rows).toHaveLength(results.length);
    const first = within(rows[0]);
    expect(first.getByText(results[0].title)).toBeInTheDocument();
    expect(first.getByText(/push opens so far/)).toBeInTheDocument();
    expect(first.getByText(/started in the/)).toBeInTheDocument();
    expect(first.getByText(/sent by .+ · \d+ failed · \d+ removed/)).toBeInTheDocument();
  });

  it("says why a push is not measured, in words", () => {
    render(<PushResults results={samplePushResults(NOW)} />);
    const list = within(screen.getByRole("list", { name: "recent pushes" }));
    for (const reason of [
      /sent without a link/,
      /sent before links were tagged/,
      /leads outside the site/,
      /already carries another tag/,
      /Reached no device/,
    ]) {
      expect(list.getByText(reason)).toBeInTheDocument();
    }
  });

  it("says no push was sent yet", () => {
    render(<PushResults results={[]} />);
    expect(screen.getByTestId("answer").textContent).toBe("No push sent yet.");
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("shows unavailable, with no figure, when the results couldn't be read", () => {
    render(<PushResults results={null} />);
    expect(screen.getByTestId("answer").textContent).toBe(
      "Push results couldn't be read just now.",
    );
    expect(screen.getByText("The pushes couldn't be read.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
