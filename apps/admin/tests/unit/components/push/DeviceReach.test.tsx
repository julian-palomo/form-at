import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DeviceReach } from "~/components/push/DeviceReach";

const sentence = () => screen.getByTestId("device-reach").textContent;

describe("DeviceReach", () => {
  it("says how many devices a push reaches", () => {
    render(<DeviceReach count={42} />);
    expect(sentence()).toBe("A push reaches 42 devices today.");
  });

  it("says device for one", () => {
    render(<DeviceReach count={1} />);
    expect(sentence()).toBe("A push reaches 1 device today.");
  });

  it("says 0 for a real zero", () => {
    render(<DeviceReach count={0} />);
    expect(sentence()).toBe("A push reaches 0 devices today.");
  });

  it("says the count couldn't be read, with no 0", () => {
    render(<DeviceReach count={null} />);
    expect(sentence()).toBe("How many devices a push reaches couldn't be read just now.");
    expect(sentence()).not.toMatch(/\d/);
  });
});
