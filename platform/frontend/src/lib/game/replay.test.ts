import { describe, expect, it } from "vitest";
import { createGame, applyAction } from "./engine";
import { buildReplayKeyframes, replayOneEvent } from "./replay";

describe("game replay", () => {
  it("replays roll_dice with stored dice values", () => {
    let initial = createGame("g1", [{ name: "A", seatIndex: 0 }], 99);
    initial = { ...initial, currentSeat: 0, turnPhase: "pre_roll" };

    const events = [
      {
        sequence_number: 1,
        player_id: 0,
        event_type: "roll_dice",
        payload: {
          type: "roll_dice",
          seatIndex: 0,
          die1: 2,
          die2: 2,
          log: ["A rolled 2+2=4"],
        },
      },
    ];

    const keyframes = buildReplayKeyframes(initial, events);
    expect(keyframes.length).toBe(2);
    expect(keyframes[1].state.players[0].position).toBe(4);
    expect(keyframes[1].state.lastRoll).toEqual([2, 2]);
  });

  it("replays buy and end_turn sequence", () => {
    let state = createGame("g2", [{ name: "A", seatIndex: 0 }], 1);
    state = { ...state, turnPhase: "pending_buy", currentSeat: 0 };
    state.players[0].position = 1;

    const events = [
      {
        sequence_number: 1,
        player_id: 0,
        event_type: "buy_property",
        payload: { type: "buy_property", seatIndex: 0, log: ["A bought Maple Lane"] },
      },
      {
        sequence_number: 2,
        player_id: 0,
        event_type: "end_turn",
        payload: { type: "end_turn", seatIndex: 0, log: ["A ended turn"] },
      },
    ];

    const keyframes = buildReplayKeyframes(state, events);
    expect(keyframes.length).toBeGreaterThanOrEqual(2);
    expect(keyframes[1].state.players[0].properties).toContain(1);
  });

  it("replayOneEvent returns null for roll without dice", () => {
    const state = createGame("g3", [{ name: "A", seatIndex: 0 }], 2);
    const next = replayOneEvent(state, {
      sequence_number: 1,
      player_id: 0,
      event_type: "roll_dice",
      payload: { type: "roll_dice" },
    });
    expect(next).toBeNull();
  });
});
