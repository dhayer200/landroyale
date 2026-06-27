import { applyAction } from "./engine";
import type { GameState, TradeOffer } from "./types";

export interface StoredGameEvent {
  sequence_number: number;
  player_id: number | null;
  event_type: string;
  payload: unknown;
}

export interface ReplayKeyframe {
  seq: number;
  label: string;
  state: GameState;
}

const REPLAYABLE = new Set([
  "roll_dice",
  "buy_property",
  "decline_property",
  "end_turn",
  "pay_bail",
  "use_goojf",
  "build_house",
  "sell_house",
  "mortgage",
  "unmortgage",
  "auction_bid",
  "auction_pass",
  "pay_debt",
  "declare_bankruptcy",
  "trade_create",
  "trade_accept",
  "trade_reject",
  "trade_cancel",
]);

const SKIP_TYPES = new Set(["chat", "_log", "game_end"]);

function parsePayload(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return raw as Record<string, unknown>;
}

function seatForEvent(ev: StoredGameEvent, payload: Record<string, unknown>): number | null {
  if (ev.player_id != null) return ev.player_id;
  const s = payload.seatIndex;
  return typeof s === "number" ? s : null;
}

function tradeFromPayload(payload: Record<string, unknown>): TradeOffer | null {
  const t = payload.trade;
  if (!t || typeof t !== "object") return null;
  return t as TradeOffer;
}

function findPendingTrade(state: GameState, trade: TradeOffer): TradeOffer | undefined {
  return state.pendingTrades.find(
    t =>
      t.status === "pending" &&
      t.fromSeat === trade.fromSeat &&
      t.toSeat === trade.toSeat,
  );
}

function paramsForReplay(
  action: string,
  payload: Record<string, unknown>,
  state: GameState,
): Record<string, unknown> | null {
  switch (action) {
    case "roll_dice": {
      const die1 = payload.die1;
      const die2 = payload.die2;
      if (typeof die1 !== "number" || typeof die2 !== "number") return null;
      return { die1, die2 };
    }
    case "build_house":
    case "sell_house":
    case "mortgage":
    case "unmortgage":
      return payload.position != null ? { position: payload.position } : null;
    case "auction_bid":
      return payload.amount != null ? { amount: payload.amount } : null;
    case "trade_create": {
      const trade = tradeFromPayload(payload);
      if (!trade) return null;
      return { toSeat: trade.toSeat, offered: trade.offered, requested: trade.requested };
    }
    case "trade_accept":
    case "trade_reject":
    case "trade_cancel": {
      const trade = tradeFromPayload(payload);
      if (trade) {
        const pending = findPendingTrade(state, trade);
        if (pending) return { tradeId: pending.id };
      }
      if (typeof payload.tradeId === "string") return { tradeId: payload.tradeId };
      return null;
    }
    default:
      return {};
  }
}

function resolveAction(eventType: string): string | null {
  if (REPLAYABLE.has(eventType)) return eventType;
  if (eventType === "trade_offer") return "trade_create";
  if (eventType === "trade_accepted") return "trade_accept";
  if (eventType === "trade_rejected") return "trade_reject";
  if (eventType === "trade_cancelled") return "trade_cancel";
  return null;
}

function keyframeLabel(
  action: string,
  payload: Record<string, unknown>,
  state: GameState,
  seat: number,
): string {
  const logLine = Array.isArray(payload.log) ? payload.log[0] : null;
  if (typeof logLine === "string" && logLine.length > 0) {
    return logLine.length > 72 ? `${logLine.slice(0, 69)}…` : logLine;
  }
  const name = state.players[seat]?.name ?? `Seat ${seat + 1}`;
  return `${name} · ${action.replace(/_/g, " ")}`;
}

/** Replay stored events into a timeline of board states for scrubbing. */
export function buildReplayKeyframes(
  initialState: GameState,
  events: StoredGameEvent[],
): ReplayKeyframe[] {
  let state = structuredClone(initialState) as GameState;
  const keyframes: ReplayKeyframe[] = [
    { seq: 0, label: "Game start", state: structuredClone(state) as GameState },
  ];

  for (const ev of events) {
    if (SKIP_TYPES.has(ev.event_type)) continue;

    const action = resolveAction(ev.event_type);
    if (!action) continue;

    const payload = parsePayload(ev.payload);
    const seat = seatForEvent(ev, payload);
    if (seat == null) continue;

    const params = paramsForReplay(action, payload, state);
    if (params == null) continue;

    const res = applyAction(state, seat, action, params);
    if (!res.ok) continue;

    state = res.state;
    keyframes.push({
      seq: ev.sequence_number,
      label: keyframeLabel(action, payload, state, seat),
      state: structuredClone(state) as GameState,
    });
  }

  if (state.isOver && keyframes[keyframes.length - 1]?.seq !== events[events.length - 1]?.sequence_number) {
    keyframes.push({
      seq: events[events.length - 1]?.sequence_number ?? keyframes.length,
      label: "Game over",
      state: structuredClone(state) as GameState,
    });
  }

  return keyframes;
}

/** Advance state by one stored event; returns null if the event is not replayable. */
export function replayOneEvent(
  state: GameState,
  ev: StoredGameEvent,
): GameState | null {
  if (SKIP_TYPES.has(ev.event_type)) return state;

  const action = resolveAction(ev.event_type);
  if (!action) return state;

  const payload = parsePayload(ev.payload);
  const seat = seatForEvent(ev, payload);
  if (seat == null) return state;

  const params = paramsForReplay(action, payload, state);
  if (params == null) return null;

  const res = applyAction(state, seat, action, params);
  return res.ok ? res.state : null;
}

export function keyframeIndexForSeq(keyframes: ReplayKeyframe[], seq: number): number {
  const idx = keyframes.findIndex(k => k.seq === seq);
  return idx >= 0 ? idx : 0;
}
