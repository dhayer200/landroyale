import { describe, expect, it } from "vitest";
import { teamBySeatForFormat, partnerSeat } from "./teams";

describe("teams", () => {
  it("assigns opposite partners for 2v2", () => {
    const map = teamBySeatForFormat("2v2", 4)!;
    expect(map[0]).toBe(0);
    expect(map[2]).toBe(0);
    expect(map[1]).toBe(1);
    expect(map[3]).toBe(1);
  });

  it("finds living partner", () => {
    const map = teamBySeatForFormat("2v2", 4)!;
    const players = [
      { seatIndex: 0, isBankrupt: true },
      { seatIndex: 1, isBankrupt: false },
      { seatIndex: 2, isBankrupt: false },
      { seatIndex: 3, isBankrupt: false },
    ];
    expect(partnerSeat(map, players, 0)).toBe(2);
    expect(partnerSeat(map, players, 1)).toBe(3);
  });
});
