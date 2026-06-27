import { describe, expect, it } from "vitest";
import { CHANCE_CARDS } from "./cards";
import { deckDrawStatus } from "./squareInfo";

describe("deckDrawStatus", () => {
  it("splits deck into drawn and remaining for current cycle", () => {
    const { done, remaining } = deckDrawStatus(CHANCE_CARDS, 3);
    expect(done).toHaveLength(3);
    expect(remaining).toHaveLength(CHANCE_CARDS.length - 3);
    expect(remaining[0].id).toBe("c4");
  });

  it("treats index 0 as full deck remaining", () => {
    const { done, remaining } = deckDrawStatus(CHANCE_CARDS, 0);
    expect(done).toHaveLength(0);
    expect(remaining).toHaveLength(CHANCE_CARDS.length);
  });
});
