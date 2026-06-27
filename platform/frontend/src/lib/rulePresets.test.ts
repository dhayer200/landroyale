import { describe, expect, it } from "vitest";
import { DEFAULT_RULES, mergeRules, parseRulesJson, rulesSummary } from "./rulePresets";

describe("rulePresets", () => {
  it("parses defaults for missing or invalid input", () => {
    expect(parseRulesJson(null)).toEqual(DEFAULT_RULES);
    expect(parseRulesJson(undefined)).toEqual(DEFAULT_RULES);
    expect(parseRulesJson("bad")).toEqual(DEFAULT_RULES);
    expect(parseRulesJson(null).afkPolicy).toBe("ai_until_back");
    expect(parseRulesJson(null).afkTimerMs).toBe(120_000);
  });

  it("clamps starting cash and preserves toggles", () => {
    const rules = parseRulesJson({
      startingCash: 99_999,
      freeParkingJackpot: true,
      auctionOnDecline: false,
      doubleGoSalary: true,
      oneHotelPerMonopoly: true,
    });
    expect(rules.startingCash).toBe(10_000);
    expect(rules.freeParkingJackpot).toBe(true);
    expect(rules.auctionOnDecline).toBe(false);
    expect(rules.doubleGoSalary).toBe(true);
    expect(rules.oneHotelPerMonopoly).toBe(true);
  });

  it("mergeRules overlays partial config", () => {
    expect(mergeRules({ startingCash: 2500 }).startingCash).toBe(2500);
    expect(mergeRules({ startingCash: 2500 }).auctionOnDecline).toBe(true);
  });

  it("summarizes active house rules", () => {
    expect(rulesSummary(DEFAULT_RULES)).toBe("$1,500 start");
    expect(rulesSummary({
      ...DEFAULT_RULES,
      afkTimerMs: 0,
    })).toBe("$1,500 start · AFK off");
    expect(rulesSummary({
      ...DEFAULT_RULES,
      startingCash: 3000,
      freeParkingJackpot: true,
      doubleGoSalary: true,
      auctionOnDecline: false,
      oneHotelPerMonopoly: true,
      afkPolicy: "replace_ai",
    })).toBe("$3,000 start · Free Parking pot · $400 Go · no auctions · 1 hotel/color · AFK 2 min · AI replacement");
  });
});
