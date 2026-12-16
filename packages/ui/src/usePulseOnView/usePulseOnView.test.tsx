import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Button } from "../Button/Button";
import { usePulseOnView } from "./usePulseOnView";

// jsdom has no IntersectionObserver: this stand-in keeps the callback so the
// test can say when the element enters and leaves the viewport.
let report: (isIntersecting: boolean) => void = () => {};
class FakeObserver {
  constructor(cb: IntersectionObserverCallback) {
    report = (isIntersecting) =>
      cb(
        [{ isIntersecting } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      );
  }
  observe() {}
  disconnect() {}
}

beforeEach(() => vi.stubGlobal("IntersectionObserver", FakeObserver));
afterEach(() => vi.unstubAllGlobals());

function Buy() {
  const view = usePulseOnView<HTMLButtonElement>();
  return (
    <Button variant="primary" ref={view.ref} pulse={view.inView}>
      buy
    </Button>
  );
}

describe("usePulseOnView", () => {
  it("puts the pulse on each time the button comes into view, and off when it leaves", () => {
    render(<Buy />);
    const button = screen.getByRole("button");
    const pulse = "motion-safe:animate-border-pulse";
    expect(button).not.toHaveClass(pulse);
    act(() => report(true));
    expect(button).toHaveClass(pulse);
    act(() => report(false));
    expect(button).not.toHaveClass(pulse);
    act(() => report(true));
    expect(button).toHaveClass(pulse);
  });
});
