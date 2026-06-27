import { describe, expect, it } from "vitest";
import { createGame, applyAction } from "./engine";
import { collectFreeParkingJackpot, payToBank } from "./gameRules";
import { DEFAULT_RULES } from "../rulePresets";

describe("house rules engine", () => {
  it("leaves property unowned when auctions are off", () => {
    let state = createGame("g1", [
      { name: "A", seatIndex: 0 },
      { name: "B", seatIndex: 1 },
    ], 42, { rules: { ...DEFAULT_RULES, auctionOnDecline: false } });

    state.players[0].position = 1;
    state = { ...state, turnPhase: "pending_buy", currentSeat: 0 };

    const result = applyAction(state, 0, "decline_property");
    expect(result.ok).toBe(true);
    expect(result.state.turnPhase).toBe("post_roll");
    expect(result.state.auction).toBeUndefined();
    expect(result.state.players[0].properties).not.toContain(1);
  });

  it("pools bank payments and pays out on Free Parking", () => {
    const state = createGame("g2", [{ name: "A", seatIndex: 0 }], 7, {
      rules: { ...DEFAULT_RULES, freeParkingJackpot: true },
    });
    state.players[0].cash = 500;

    payToBank(state, 0, 200);
    expect(state.freeParkingPool).toBe(200);
    expect(state.players[0].cash).toBe(300);

    const { amount } = collectFreeParkingJackpot(state, 0);
    expect(amount).toBe(200);
    expect(state.players[0].cash).toBe(500);
    expect(state.freeParkingPool).toBe(0);
  });
});
