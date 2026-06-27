import { describe, expect, it } from "vitest";
import { turnLimitMs, TURN_LIMIT_MS } from "./timerConfig";

describe("timerConfig", () => {
  it("maps timer modes to milliseconds", () => {
    expect(turnLimitMs("none")).toBeNull();
    expect(turnLimitMs("blitz")).toBe(TURN_LIMIT_MS.blitz);
    expect(turnLimitMs("rapid")).toBe(60_000);
  });
});
