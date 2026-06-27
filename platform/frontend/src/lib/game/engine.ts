import type { GameState, PlayerState, AvailableAction, ActionResult, GameEvent, TradeOffer, TradeAsset } from "./types";
import { BOARD, COLOR_GROUPS, RAILROAD_POSITIONS, UTILITY_POSITIONS, colorGroupOf } from "./board";
import {
  CHANCE_CARDS, COMMUNITY_CHEST_CARDS, shuffleDeck, applyCardEffect,
} from "./cards";
import { partnerSeat, type GameFormat } from "../teams";
import { DEFAULT_RULES, type GameRules } from "../rulePresets";
import { collectFreeParkingJackpot, goSalaryAmount, payToBank, rulesOf } from "./gameRules";

// ─── Factory ─────────────────────────────────────────────────────────────────

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const result = [...arr];
  let s = seed >>> 0;
  function rand() {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  }
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createGame(
  gameId: string,
  players: Array<{ name: string; seatIndex: number }>,
  seed?: number,
  opts?: { format?: GameFormat; teamBySeat?: Record<number, number>; rules?: GameRules },
): GameState {
  const rngSeed = seed ?? Math.floor(Math.random() * 0xFFFFFFFF);
  const turnOrder = seededShuffle(players.map(p => p.seatIndex), rngSeed);
  const rules: GameRules = { ...DEFAULT_RULES, ...opts?.rules };
  return {
    gameId,
    turnNumber: 0,
    currentSeat: turnOrder[0],
    turnOrder,
    turnPhase: "pre_roll",
    gamePhase: "acquisition",
    format: opts?.format ?? "ffa",
    teamBySeat: opts?.teamBySeat,
    rules,
    freeParkingPool: 0,
    players: players.map(p => ({
      seatIndex: p.seatIndex,
      name: p.name,
      cash: rules.startingCash,
      position: 0,
      inJail: false,
      jailTurns: 0,
      properties: [],
      houses: {},
      mortgaged: [],
      purchasePrices: {},
      isBankrupt: false,
      goojfCards: 0,
      consecutiveDoubles: 0,
    })),
    ownership: {},
    housesInBank: 32,
    hotelsInBank: 12,
    lastRoll: null,
    chanceIndex: 0,
    communityChestIndex: 0,
    isOver: false,
    winnerSeat: null,
    pendingTrades: [],
    auction: undefined,
    pendingPayment: undefined,
  };
}

// ─── Available Actions ────────────────────────────────────────────────────────

export function getAvailableActions(state: GameState, seatIndex: number): AvailableAction[] {
  if (state.isOver) return [];

  // Auction is an off-turn phase — activeSeat controls who acts
  if (state.turnPhase === "auction" && state.auction) {
    if (state.auction.activeSeat !== seatIndex) return [];
    if (state.auction.passed.includes(seatIndex)) return [];
    const sq = BOARD[state.auction.position];
    const minBid = state.auction.highBid + 1;
    const player = state.players[seatIndex];
    const actions: AvailableAction[] = [];
    if (player && player.cash >= minBid) {
      actions.push({ id: "auction_bid", label: `Bid $${minBid}`, params: { amount: minBid }, style: "primary" });
      // Allow custom amount — frontend shows input; this is the minimum
    }
    actions.push({ id: "auction_pass", label: state.auction.highBid === 0 ? "Pass (no bid)" : "Pass", style: "secondary" });
    void sq;
    return actions;
  }

  // pending_payment: player must raise cash or go bankrupt
  if (state.turnPhase === "pending_payment") {
    if (state.currentSeat !== seatIndex) return [];
    const actions: AvailableAction[] = [];
    actions.push(...getManagementActions(state, seatIndex));
    const player = state.players[seatIndex];
    const payment = state.pendingPayment;
    if (payment && player) {
      const canPay = player.cash >= payment.amount;
      actions.push({ id: "pay_debt", label: `Pay $${payment.amount}`, style: "primary", disabled: !canPay, disabledReason: canPay ? undefined : "Sell or mortgage first" });
      actions.push({ id: "declare_bankruptcy", label: "Declare Bankruptcy", style: "danger" });
    }
    return actions;
  }

  if (state.currentSeat !== seatIndex) return [];

  const player = state.players[seatIndex];
  if (!player || player.isBankrupt) return [];

  const actions: AvailableAction[] = [];

  if (state.turnPhase === "pre_roll") {
    if (player.inJail) {
      if (player.jailTurns < 3) {
        actions.push({ id: "roll_dice", label: "Roll for Doubles", style: "secondary" });
      }
      if (player.goojfCards > 0) {
        actions.push({ id: "use_goojf", label: "Use Get Out of Jail Free", style: "primary" });
      }
      // Must pay on turn 3
      actions.push({
        id: "pay_bail",
        label: "Pay $50 Bail",
        style: player.jailTurns >= 3 ? "primary" : "secondary",
        disabled: player.cash < 50,
        disabledReason: player.cash < 50 ? "Not enough cash" : undefined,
      });
    } else {
      actions.push({ id: "roll_dice", label: "🎲 Roll Dice", style: "primary" });
    }
    actions.push(...getManagementActions(state, seatIndex));
  }

  if (state.turnPhase === "pending_buy") {
    const pos = player.position;
    const sq = BOARD[pos];
    actions.push({
      id: "buy_property",
      label: `Buy ${sq.name} — $${sq.price}`,
      style: "primary",
      disabled: player.cash < (sq.price ?? 0),
      disabledReason: player.cash < (sq.price ?? 0) ? "Not enough cash" : undefined,
    });
    actions.push({
      id: "decline_property",
      label: rulesOf(state).auctionOnDecline ? "Decline — start auction" : "Pass — leave unowned",
      style: "secondary",
    });
  }

  if (state.turnPhase === "post_roll") {
    actions.push(...getManagementActions(state, seatIndex));
    actions.push({ id: "end_turn", label: "End Turn →", style: "primary" });
  }

  if (state.turnPhase === "pending_jail") {
    // Jail actions already handled in pre_roll — this phase is same
  }

  return actions;
}

function getManagementActions(state: GameState, seatIndex: number): AvailableAction[] {
  const player = state.players[seatIndex];
  const actions: AvailableAction[] = [];

  for (const pos of player.properties) {
    const sq = BOARD[pos];
    const isMortgaged = player.mortgaged.includes(pos);

    if (isMortgaged) {
      const unmortgageCost = Math.floor((sq.mortgageValue ?? 0) * 1.1);
      actions.push({
        id: "unmortgage",
        label: `Unmortgage ${sq.name} ($${unmortgageCost})`,
        params: { position: pos },
        style: "secondary",
        disabled: player.cash < unmortgageCost,
        disabledReason: player.cash < unmortgageCost ? "Not enough cash" : undefined,
      });
      continue;
    }

    // Mortgage: only if no houses in color group
    const group = colorGroupOf(pos);
    const groupHasHouses = group.some(p => (player.houses[p] ?? 0) > 0);
    if (!groupHasHouses) {
      actions.push({
        id: "mortgage",
        label: `Mortgage ${sq.name} (+$${sq.mortgageValue})`,
        params: { position: pos },
        style: "danger",
      });
    }

    // Build house: own full color group, no mortgage in group, even building, bank has supply
    if (sq.type === "property" && sq.color && sq.houseCost) {
      const groupPositions = COLOR_GROUPS[sq.color] ?? [];
      const ownsAll = groupPositions.every(p => player.properties.includes(p));
      const noneGroupMortgaged = groupPositions.every(p => !player.mortgaged.includes(p));
      const currentHouses = player.houses[pos] ?? 0;
      const maxGroupHouses = Math.max(...groupPositions.map(p => player.houses[p] ?? 0));
      // Even-building: can only build on this property if it's at the current group max
      const canBuildHere = currentHouses === maxGroupHouses;
      const isHotel = currentHouses === 5;
      const wouldBeHotel = currentHouses === 4;

      if (ownsAll && noneGroupMortgaged && !isHotel && canBuildHere) {
        const needsHotel = wouldBeHotel;
        const hasSupply = needsHotel ? state.hotelsInBank > 0 : state.housesInBank > 0;
        const groupHasHotel = groupPositions.some(p => (player.houses[p] ?? 0) === 5);
        const hotelBlocked = needsHotel && rulesOf(state).oneHotelPerMonopoly && groupHasHotel;
        actions.push({
          id: "build_house",
          label: `Build ${needsHotel ? "Hotel" : "House"} on ${sq.name} [${currentHouses}→${currentHouses + 1}] ($${sq.houseCost})`,
          params: { position: pos },
          style: "secondary",
          disabled: player.cash < sq.houseCost || !hasSupply || hotelBlocked,
          disabledReason: hotelBlocked
            ? "One hotel per monopoly (house rule)"
            : !hasSupply ? "Bank ran out" : player.cash < sq.houseCost ? "Not enough cash" : undefined,
        });
      }

      // Sell house (even-building enforced: can only sell from properties at the group max)
      if (currentHouses > 0) {
        const minGroupHouses = Math.min(...groupPositions.map(p => player.houses[p] ?? 0));
        const canSell = currentHouses === Math.max(...groupPositions.map(p => player.houses[p] ?? 0));
        void minGroupHouses;
        if (canSell) {
          actions.push({
            id: "sell_house",
            label: `Sell ${currentHouses === 5 ? "Hotel" : "House"} on ${sq.name} [${currentHouses}→${currentHouses - 1}] (+$${Math.floor(sq.houseCost / 2)})`,
            params: { position: pos },
            style: "secondary",
          });
        }
      }
    }
  }

  return actions;
}

// ─── Server-side invariant guard ─────────────────────────────────────────────

function assertInvariants(state: GameState): string | null {
  if (state.turnPhase === "auction" && !state.auction) return "auction phase with no auction object";
  if (state.turnPhase === "pending_payment" && !state.pendingPayment) return "pending_payment phase with no pendingPayment object";
  if (state.turnPhase === "pending_buy") {
    const player = state.players[state.currentSeat];
    if (!player) return "pending_buy with missing currentSeat player";
  }
  if (!state.isOver) {
    const cur = state.players[state.currentSeat];
    if (cur?.isBankrupt) return `currentSeat ${state.currentSeat} is bankrupt but game is not over`;
  }
  // Check for property double-ownership
  const seen = new Map<number, number>();
  for (const p of state.players) {
    for (const pos of p.properties) {
      if (seen.has(pos)) return `property ${pos} double-owned by seat ${seen.get(pos)} and ${p.seatIndex}`;
      seen.set(pos, p.seatIndex);
    }
  }
  return null;
}

// ─── Apply Action ─────────────────────────────────────────────────────────────

export function applyAction(
  state: GameState,
  seatIndex: number,
  action: string,
  params: Record<string, unknown> = {},
): ActionResult {
  // Reject actions from bankrupt players (except trades which may cancel)
  const actor = state.players[seatIndex];
  if (actor?.isBankrupt && action !== "trade_cancel") {
    return { ok: false, error: "Bankrupt players cannot act", state, events: [] };
  }

  // Block non-auction actions during auction (except trade management)
  if (state.turnPhase === "auction" && !["auction_bid", "auction_pass", "trade_cancel", "trade_create"].includes(action)) {
    return { ok: false, error: "Auction in progress — only bid/pass allowed", state, events: [] };
  }

  // Block non-payment actions during pending_payment (except selling/mortgaging/declaring)
  const paymentAllowed = ["pay_debt", "declare_bankruptcy", "sell_house", "mortgage", "trade_cancel"];
  if (state.turnPhase === "pending_payment" && !paymentAllowed.includes(action)) {
    return { ok: false, error: "Payment pending — sell assets, pay, or declare bankruptcy", state, events: [] };
  }

  // Off-turn actions
  if (action === "trade_accept" || action === "trade_reject") {
    return doTradeResponse(state, seatIndex, action === "trade_accept", params.tradeId as string);
  }
  if (action === "trade_cancel") {
    return doTradeCancel(state, seatIndex, params.tradeId as string);
  }
  if (action === "auction_bid") {
    return doAuctionBid(state, seatIndex, params.amount as number);
  }
  if (action === "auction_pass") {
    return doAuctionPass(state, seatIndex);
  }
  if (action === "pay_debt") {
    return doPayDebt(state, seatIndex);
  }
  if (action === "declare_bankruptcy") {
    return doDeclare(state, seatIndex);
  }

  if (state.currentSeat !== seatIndex) {
    return { ok: false, error: "Not your turn", state, events: [] };
  }

  switch (action) {
    case "roll_dice": {
      const forced =
        typeof params.die1 === "number" && typeof params.die2 === "number"
          ? { die1: params.die1, die2: params.die2 }
          : undefined;
      return guardedResult(doRollDice(state, seatIndex, forced));
    }
    case "buy_property": return guardedResult(doBuyProperty(state, seatIndex));
    case "decline_property": return guardedResult(doDeclineProperty(state, seatIndex));
    case "end_turn": return guardedResult(doEndTurn(state, seatIndex));
    case "trade_create": return guardedResult(doTradeCreate(state, seatIndex, params));
    case "pay_bail": return guardedResult(doPayBail(state, seatIndex));
    case "use_goojf": return guardedResult(doUseGoojf(state, seatIndex));
    case "build_house": return guardedResult(doBuildHouse(state, seatIndex, params.position as number));
    case "sell_house": return guardedResult(doSellHouse(state, seatIndex, params.position as number));
    case "mortgage": return guardedResult(doMortgage(state, seatIndex, params.position as number));
    case "unmortgage": return guardedResult(doUnmortgage(state, seatIndex, params.position as number));
    case "force_end": {
      if (seatIndex !== 0) return { ok: false, error: "Only the host can end the game", state, events: [] };
      const newState = deepClone(state);
      const active = newState.players.filter(p => !p.isBankrupt);
      const winner = active.reduce((best, p) => computeNetWorth(p) > computeNetWorth(best) ? p : best);
      newState.isOver = true;
      newState.winnerSeat = winner.seatIndex;
      newState.gamePhase = "over";
      return guardedResult({ ok: true, state: newState, events: [makeEvent("game_end", seatIndex, [`Host ended the game — ${winner.name} wins by net worth!`], { winnerSeat: winner.seatIndex })] });
    }
    default:
      return { ok: false, error: `Unknown action: ${action}`, state, events: [] };
  }
}

function guardedResult(result: ActionResult): ActionResult {
  if (!result.ok) return result;
  const violation = assertInvariants(result.state);
  if (violation) {
    console.error(`[Engine] Invariant violation after action: ${violation}`);
    // Return the result anyway — don't hide bugs by silently reverting, just log
  }
  return result;
}

// ─── Roll Dice ────────────────────────────────────────────────────────────────

function doRollDice(
  state: GameState,
  seatIndex: number,
  forced?: { die1: number; die2: number },
): ActionResult {
  if (state.turnPhase !== "pre_roll") {
    return { ok: false, error: "Cannot roll right now", state, events: [] };
  }

  const d1 = forced?.die1 ?? Math.floor(Math.random() * 6) + 1;
  const d2 = forced?.die2 ?? Math.floor(Math.random() * 6) + 1;
  const total = d1 + d2;
  const isDoubles = d1 === d2;

  let newState = deepClone(state);
  const player = newState.players[seatIndex];
  newState.lastRoll = [d1, d2];

  const events: GameEvent[] = [];

  // Jail roll logic
  if (player.inJail) {
    if (isDoubles) {
      player.inJail = false;
      player.jailTurns = 0;
      player.consecutiveDoubles = 0;
      events.push(makeEvent("jail_exit", seatIndex, [`${player.name} rolled doubles and got out of jail!`], { die1: d1, die2: d2 }));
    } else {
      player.jailTurns++;
      if (player.jailTurns >= 3) {
        payToBank(newState, seatIndex, 50);
        player.inJail = false;
        player.jailTurns = 0;
        const poolNote = rulesOf(newState).freeParkingJackpot ? " (added to Free Parking pot)" : "";
        events.push(makeEvent("pay_bail", seatIndex, [`${player.name} paid $50 bail (forced after 3 turns)${poolNote}`], { amount: 50 }));
      } else {
        events.push(makeEvent("roll_dice", seatIndex, [`${player.name} rolled ${d1}+${d2}=${total} — no doubles, stuck in jail (turn ${player.jailTurns}/3)`], { die1: d1, die2: d2, inJail: true }));
        newState.turnPhase = "post_roll";
        return { ok: true, state: newState, events };
      }
    }
  } else {
    // Check for 3 consecutive doubles
    if (isDoubles) {
      player.consecutiveDoubles++;
      if (player.consecutiveDoubles >= 3) {
        player.position = 10;
        player.inJail = true;
        player.jailTurns = 0;
        player.consecutiveDoubles = 0;
        events.push(makeEvent("roll_dice", seatIndex, [`${player.name} rolled ${d1}+${d2} — 3 doubles in a row, sent to Jail!`], { die1: d1, die2: d2 }));
        events.push(makeEvent("go_to_jail", seatIndex, [], {}));
        newState.turnPhase = "post_roll";
        return { ok: true, state: newState, events };
      }
    } else {
      player.consecutiveDoubles = 0;
    }
  }

  // Move player
  const oldPos = player.position;
  const newPos = (player.position + total) % 40;
  const passedGo = newPos < oldPos || (oldPos === 0 && newPos >= 0);
  const landedOnGo = newPos === 0;

  if (!landedOnGo && passedGo) {
    const salary = goSalaryAmount(state);
    player.cash += salary;
    events.push(makeEvent("collect_go", seatIndex, [`${player.name} passed Go — collected $${salary}`], { amount: salary }));
  }
  if (landedOnGo) {
    const salary = goSalaryAmount(state);
    player.cash += salary;
    events.push(makeEvent("collect_go", seatIndex, [`${player.name} landed on Go — collected $${salary}`], { amount: salary }));
  }

  player.position = newPos;
  const sq = BOARD[newPos];

  events.push(makeEvent("roll_dice", seatIndex, [
    `${player.name} rolled ${d1}+${d2}=${total}${isDoubles ? " (Doubles!)" : ""}, moved to ${sq.name}`,
  ], { die1: d1, die2: d2, position: newPos }));

  // Handle landing
  const { state: s2, events: landEvents, nextPhase } = handleLanding(newState, seatIndex);
  newState = s2;
  events.push(...landEvents);

  if (nextPhase) {
    newState.turnPhase = nextPhase;
  } else if (isDoubles && !newState.players[seatIndex].inJail) {
    newState.turnPhase = "pre_roll"; // doubles → roll again
  } else {
    newState.turnPhase = "post_roll";
  }

  return { ok: true, state: newState, events };
}

// ─── Landing Handler ──────────────────────────────────────────────────────────

function handleLanding(
  state: GameState,
  seatIndex: number,
): { state: GameState; events: GameEvent[]; nextPhase?: "pending_buy" | "post_roll" } {
  const player = state.players[seatIndex];
  const pos = player.position;
  const sq = BOARD[pos];
  const events: GameEvent[] = [];
  let newState = state;

  switch (sq.type) {
    case "go_to_jail": {
      newState = deepClone(state);
      const p = newState.players[seatIndex];
      p.position = 10;
      p.inJail = true;
      p.jailTurns = 0;
      p.consecutiveDoubles = 0;
      events.push(makeEvent("go_to_jail", seatIndex, [`${player.name} landed on Go To Jail — sent to Jail!`], {}));
      return { state: newState, events, nextPhase: "post_roll" };
    }

    case "tax": {
      newState = deepClone(state);
      const amt = Math.min(sq.taxAmount!, newState.players[seatIndex].cash);
      payToBank(newState, seatIndex, amt);
      events.push(makeEvent("pay_tax", seatIndex, [`${player.name} paid $${amt} tax${rulesOf(newState).freeParkingJackpot ? " (to Free Parking pot)" : ""}`], { amount: amt }));
      return { state: newState, events };
    }

    case "free_parking": {
      newState = deepClone(state);
      const { amount, log } = collectFreeParkingJackpot(newState, seatIndex);
      if (log) events.push(makeEvent("free_parking", seatIndex, [log], { amount }));
      return { state: newState, events };
    }

    case "property":
    case "railroad":
    case "utility": {
      const ownerId = state.ownership[pos];
      if (ownerId === undefined) {
        // Unowned — offer to buy
        return { state, events, nextPhase: "pending_buy" };
      }
      if (ownerId === seatIndex) {
        events.push(makeEvent("land_own", seatIndex, [`${player.name} landed on own property: ${sq.name}`], {}));
        return { state, events };
      }
      const owner = state.players[ownerId];
      if (!owner || owner.mortgaged?.includes(pos)) {
        // Wait - mortgaged is on the player, not the owner correctly
        // Check if property is mortgaged by owner
        const isMortgaged = state.players[ownerId].mortgaged.includes(pos);
        if (isMortgaged) {
          events.push(makeEvent("land_mortgaged", seatIndex, [`${player.name} landed on ${sq.name} — mortgaged, no rent`], {}));
          return { state, events };
        }
      }
      // Pay rent
      const { state: s2, events: rentEvents } = payRent(state, seatIndex, ownerId, pos, state.lastRoll);
      return { state: s2, events: [...events, ...rentEvents] };
    }

    case "chance": {
      const { state: s2, events: cardEvents, nextPhase } = drawCard(state, seatIndex, "chance");
      return { state: s2, events: [...events, ...cardEvents], nextPhase };
    }

    case "community_chest": {
      const { state: s2, events: cardEvents, nextPhase } = drawCard(state, seatIndex, "community_chest");
      return { state: s2, events: [...events, ...cardEvents], nextPhase };
    }

    default:
      return { state, events };
  }
}

// ─── Rent Calculation ─────────────────────────────────────────────────────────

function payRent(
  state: GameState,
  payerSeat: number,
  ownerSeat: number,
  pos: number,
  lastRoll: [number, number] | null,
  doubleRailroad = false,
  tenxUtility = false,
): { state: GameState; events: GameEvent[] } {
  const sq = BOARD[pos];
  const newState = deepClone(state);
  const payer = newState.players[payerSeat];
  const owner = newState.players[ownerSeat];
  const events: GameEvent[] = [];

  let rent = 0;

  if (sq.type === "railroad") {
    const railroadsOwned = RAILROAD_POSITIONS.filter(p =>
      state.ownership[p] === ownerSeat && !owner.mortgaged.includes(p)
    ).length;
    rent = [0, 25, 50, 100, 200][railroadsOwned] ?? 25;
    if (doubleRailroad) rent *= 2;
  } else if (sq.type === "utility") {
    const utilitiesOwned = UTILITY_POSITIONS.filter(p =>
      state.ownership[p] === ownerSeat && !owner.mortgaged.includes(p)
    ).length;
    const diceTotal = lastRoll ? lastRoll[0] + lastRoll[1] : 7;
    if (tenxUtility) {
      rent = diceTotal * 10;
    } else {
      rent = diceTotal * (utilitiesOwned === 2 ? 10 : 4);
    }
  } else if (sq.type === "property" && sq.rent) {
    const houses = owner.houses[pos] ?? 0;
    let baseRent = sq.rent[houses];
    // Double rent for color monopoly with no houses
    if (houses === 0) {
      const group = colorGroupOf(pos);
      const hasMonopoly = group.every(p => state.ownership[p] === ownerSeat && !owner.mortgaged.includes(p));
      if (hasMonopoly) baseRent *= 2;
    }
    rent = baseRent;
  }

  if (payer.cash < rent) {
    // Player can't afford rent — pause for them to sell/mortgage/declare
    newState.turnPhase = "pending_payment";
    newState.pendingPayment = { amount: rent, toSeat: ownerSeat };
    events.push(makeEvent("rent_owed", payerSeat, [
      `${payer.name} owes $${rent} rent to ${owner.name} for ${sq.name} — must raise cash or declare bankruptcy`,
    ], { amount: rent, ownerSeat, position: pos }));
    return { state: newState, events };
  }

  payer.cash -= rent;
  owner.cash += rent;

  events.push(makeEvent("pay_rent", payerSeat, [
    `${payer.name} paid $${rent} rent to ${owner.name} for ${sq.name}`,
  ], { amount: rent, ownerSeat, position: pos }));

  return { state: newState, events };
}

// ─── Card Draw ────────────────────────────────────────────────────────────────

function drawCard(
  state: GameState,
  seatIndex: number,
  deck: "chance" | "community_chest",
): { state: GameState; events: GameEvent[]; nextPhase?: "pending_buy" | "post_roll" } {
  const cards = deck === "chance" ? shuffleDeck(CHANCE_CARDS) : shuffleDeck(COMMUNITY_CHEST_CARDS);
  const idx = deck === "chance" ? state.chanceIndex : state.communityChestIndex;
  const card = cards[idx % cards.length];

  let newState = deepClone(state);
  if (deck === "chance") {
    newState.chanceIndex = (idx + 1) % cards.length;
  } else {
    newState.communityChestIndex = (idx + 1) % cards.length;
  }

  const player = newState.players[seatIndex];
  const events: GameEvent[] = [];

  events.push(makeEvent("draw_card", seatIndex, [
    `${player.name} drew ${deck === "chance" ? "Chance" : "Community Chest"}: "${card.text}"`,
  ], { deck, card: card.id }));

  const diceTotal = state.lastRoll ? state.lastRoll[0] + state.lastRoll[1] : 7;
  const result = applyCardEffect(card, newState, player, diceTotal);
  newState = result.state;
  events.push(...result.events.filter(e => e.type !== "_log").map(e => ({ ...e })));
  for (const e of result.events.filter(e => e.type === "_log")) {
    events[events.length - 1].log.push(...e.log);
  }

  // If card advanced player, handle landing — propagate nextPhase (e.g. pending_buy for unowned railroad)
  if (result.advancedTo !== undefined && !newState.players[seatIndex].inJail) {
    const { state: s2, events: landEvents, nextPhase } = handleLanding(newState, seatIndex);
    newState = s2;
    events.push(...landEvents);
    return { state: newState, events, nextPhase };
  }

  return { state: newState, events };
}

// ─── Buy / Decline Property ───────────────────────────────────────────────────

function doBuyProperty(state: GameState, seatIndex: number): ActionResult {
  if (state.turnPhase !== "pending_buy") {
    return { ok: false, error: "Nothing to buy", state, events: [] };
  }
  const newState = deepClone(state);
  const player = newState.players[seatIndex];
  const pos = player.position;
  const sq = BOARD[pos];

  if (!sq.price) return { ok: false, error: "Not a buyable square", state, events: [] };
  if (player.cash < sq.price) return { ok: false, error: "Not enough cash", state, events: [] };

  player.cash -= sq.price;
  player.properties.push(pos);
  player.purchasePrices = { ...player.purchasePrices, [pos]: sq.price };
  newState.ownership[pos] = seatIndex;
  newState.turnPhase = "post_roll";

  const events: GameEvent[] = [
    makeEvent("buy_property", seatIndex, [
      `${player.name} bought ${sq.name} for $${sq.price}`,
    ], { position: pos, price: sq.price }),
  ];

  return { ok: true, state: newState, events };
}

function doDeclineProperty(state: GameState, seatIndex: number): ActionResult {
  if (state.turnPhase !== "pending_buy") {
    return { ok: false, error: "Nothing to decline", state, events: [] };
  }
  const newState = deepClone(state);
  const player = newState.players[seatIndex];
  const sq = BOARD[player.position];

  if (!rulesOf(newState).auctionOnDecline) {
    newState.turnPhase = "post_roll";
    const events: GameEvent[] = [
      makeEvent("decline_property", seatIndex, [
        `${player.name} passed on ${sq.name} — property stays unowned`,
      ], { position: player.position }),
    ];
    return { ok: true, state: newState, events };
  }

  // Build auction bidding order: everyone except bankrupt, starting after decliner
  const activePlayers = newState.turnOrder.filter(s => !newState.players[s]?.isBankrupt);
  const declineIdx = activePlayers.indexOf(seatIndex);
  const bidOrder = [
    ...activePlayers.slice(declineIdx + 1),
    ...activePlayers.slice(0, declineIdx + 1), // decliner bids last
  ];

  newState.turnPhase = "auction";
  newState.auction = {
    position: player.position,
    highBid: 0,
    highBidder: null,
    passed: [],
    activeSeat: bidOrder[0],
    bidOrder,
  };

  const events: GameEvent[] = [
    makeEvent("decline_property", seatIndex, [
      `${player.name} passed on ${sq.name} ($${sq.price}) — auction starts! Bidding from $1`,
    ], { position: player.position }),
  ];

  return { ok: true, state: newState, events };
}

// ─── End Turn ─────────────────────────────────────────────────────────────────

function doEndTurn(state: GameState, seatIndex: number): ActionResult {
  if (state.turnPhase !== "post_roll") {
    return { ok: false, error: "Cannot end turn yet", state, events: [] };
  }

  const newState = deepClone(state);
  const order = newState.turnOrder;
  const currentPos = order.indexOf(seatIndex);

  // Advance through turnOrder, skipping bankrupt players
  let nextPos = (currentPos + 1) % order.length;
  let safety = 0;
  while (newState.players[order[nextPos]]?.isBankrupt && safety++ < order.length) {
    nextPos = (nextPos + 1) % order.length;
  }
  const nextSeat = order[nextPos];

  newState.currentSeat = nextSeat;
  newState.turnPhase = "pre_roll";
  // Round completes when we wrap back to position 0 in the turn order
  if (nextPos <= currentPos) {
    newState.turnNumber++;
  }

  const events: GameEvent[] = [
    makeEvent("end_turn", seatIndex, [
      `${newState.players[seatIndex].name} ended their turn`,
    ], { nextSeat }),
  ];

  // Stalemate: after 200 rounds declare winner by net worth
  if (newState.turnNumber >= 200) {
    const active = newState.players.filter(p => !p.isBankrupt);
    const winner = active.reduce((best, p) => {
      const worth = computeNetWorth(p);
      const bestWorth = computeNetWorth(best);
      return worth > bestWorth ? p : best;
    });
    newState.isOver = true;
    newState.winnerSeat = winner.seatIndex;
    newState.gamePhase = "over";
    events.push(makeEvent("game_end", winner.seatIndex, [
      `Stalemate after 200 rounds — ${winner.name} wins by net worth!`,
    ], { winnerSeat: winner.seatIndex, stalemate: true }));
  }

  return { ok: true, state: newState, events };
}

// ─── Jail Actions ─────────────────────────────────────────────────────────────

function doPayBail(state: GameState, seatIndex: number): ActionResult {
  const player = state.players[seatIndex];
  if (!player.inJail) return { ok: false, error: "Not in jail", state, events: [] };
  if (player.cash < 50) return { ok: false, error: "Not enough cash", state, events: [] };

  const newState = deepClone(state);
  const p = newState.players[seatIndex];
  payToBank(newState, seatIndex, 50);
  p.inJail = false;
  p.jailTurns = 0;
  newState.turnPhase = "pre_roll";

  const poolNote = rulesOf(newState).freeParkingJackpot ? " (added to Free Parking pot)" : "";
  const events: GameEvent[] = [
    makeEvent("pay_bail", seatIndex, [`${p.name} paid $50 bail${poolNote} — free to move`], { amount: 50 }),
  ];
  return { ok: true, state: newState, events };
}

function doUseGoojf(state: GameState, seatIndex: number): ActionResult {
  const player = state.players[seatIndex];
  if (!player.inJail) return { ok: false, error: "Not in jail", state, events: [] };
  if (player.goojfCards === 0) return { ok: false, error: "No GOOJF card", state, events: [] };

  const newState = deepClone(state);
  const p = newState.players[seatIndex];
  p.goojfCards--;
  p.inJail = false;
  p.jailTurns = 0;
  newState.turnPhase = "pre_roll";

  const events: GameEvent[] = [
    makeEvent("use_goojf", seatIndex, [`${p.name} used Get Out of Jail Free card`], {}),
  ];
  return { ok: true, state: newState, events };
}

// ─── Building ─────────────────────────────────────────────────────────────────

function doBuildHouse(state: GameState, seatIndex: number, pos: number): ActionResult {
  const player = state.players[seatIndex];
  const sq = BOARD[pos];
  if (!sq.houseCost || !sq.color) return { ok: false, error: "Cannot build here", state, events: [] };
  if (!player.properties.includes(pos)) return { ok: false, error: "Don't own this", state, events: [] };

  const group = COLOR_GROUPS[sq.color] ?? [];
  if (!group.every(p => player.properties.includes(p))) return { ok: false, error: "Don't own full group", state, events: [] };
  if (group.some(p => player.mortgaged.includes(p))) return { ok: false, error: "Group has mortgaged property", state, events: [] };

  const curHouses = player.houses[pos] ?? 0;
  if (curHouses >= 5) return { ok: false, error: "Already has hotel", state, events: [] };

  const maxInGroup = Math.max(...group.map(p => player.houses[p] ?? 0));
  if (curHouses < maxInGroup) return { ok: false, error: "Must build evenly", state, events: [] };
  if (player.cash < sq.houseCost) return { ok: false, error: "Not enough cash", state, events: [] };

  const isHotel = curHouses === 4;
  if (isHotel && rulesOf(state).oneHotelPerMonopoly) {
    const hasHotelInGroup = group.some(p => p !== pos && (player.houses[p] ?? 0) === 5);
    if (hasHotelInGroup) return { ok: false, error: "One hotel per monopoly (house rule)", state, events: [] };
  }
  if (isHotel && state.hotelsInBank === 0) return { ok: false, error: "No hotels in bank", state, events: [] };
  if (!isHotel && state.housesInBank === 0) return { ok: false, error: "No houses in bank", state, events: [] };

  const newState = deepClone(state);
  const p = newState.players[seatIndex];
  p.cash -= sq.houseCost;
  p.houses[pos] = curHouses + 1;

  if (isHotel) {
    newState.hotelsInBank--;
    newState.housesInBank += 4; // hotel replaces 4 houses
  } else {
    newState.housesInBank--;
  }

  const label = isHotel ? "hotel" : "house";
  const events: GameEvent[] = [
    makeEvent("build_house", seatIndex, [
      `${p.name} built a ${label} on ${sq.name} — paid $${sq.houseCost}`,
    ], { position: pos, houses: p.houses[pos] }),
  ];
  return { ok: true, state: newState, events };
}

function doSellHouse(state: GameState, seatIndex: number, pos: number): ActionResult {
  const player = state.players[seatIndex];
  const sq = BOARD[pos];
  if (!sq.houseCost || !sq.color) return { ok: false, error: "Cannot sell here", state, events: [] };

  const curHouses = player.houses[pos] ?? 0;
  if (curHouses === 0) return { ok: false, error: "No houses to sell", state, events: [] };

  const group = COLOR_GROUPS[sq.color] ?? [];
  const minInGroup = Math.min(...group.map(p => player.houses[p] ?? 0));
  if (curHouses > minInGroup) return { ok: false, error: "Must sell evenly", state, events: [] };

  const salePrice = Math.floor(sq.houseCost / 2);
  const newState = deepClone(state);
  const p = newState.players[seatIndex];
  p.houses[pos] = curHouses - 1;
  p.cash += salePrice;

  const wasHotel = curHouses === 5;
  if (wasHotel) {
    newState.hotelsInBank++;
    newState.housesInBank -= 4;
  } else {
    newState.housesInBank++;
  }

  const events: GameEvent[] = [
    makeEvent("sell_house", seatIndex, [
      `${p.name} sold a ${wasHotel ? "hotel" : "house"} on ${sq.name} — received $${salePrice}`,
    ], { position: pos, houses: p.houses[pos] }),
  ];
  return { ok: true, state: newState, events };
}

// ─── Mortgage ─────────────────────────────────────────────────────────────────

function doMortgage(state: GameState, seatIndex: number, pos: number): ActionResult {
  const player = state.players[seatIndex];
  const sq = BOARD[pos];
  if (!sq.mortgageValue) return { ok: false, error: "Cannot mortgage", state, events: [] };
  if (!player.properties.includes(pos)) return { ok: false, error: "Don't own this", state, events: [] };
  if (player.mortgaged.includes(pos)) return { ok: false, error: "Already mortgaged", state, events: [] };

  const group = colorGroupOf(pos);
  if (group.some(p => (player.houses[p] ?? 0) > 0)) {
    return { ok: false, error: "Sell houses first", state, events: [] };
  }

  const newState = deepClone(state);
  const p = newState.players[seatIndex];
  p.cash += sq.mortgageValue;
  p.mortgaged.push(pos);

  const events: GameEvent[] = [
    makeEvent("mortgage", seatIndex, [
      `${p.name} mortgaged ${sq.name} — received $${sq.mortgageValue}`,
    ], { position: pos }),
  ];
  return { ok: true, state: newState, events };
}

function doUnmortgage(state: GameState, seatIndex: number, pos: number): ActionResult {
  const player = state.players[seatIndex];
  const sq = BOARD[pos];
  if (!sq.mortgageValue) return { ok: false, error: "Cannot unmortgage", state, events: [] };
  if (!player.mortgaged.includes(pos)) return { ok: false, error: "Not mortgaged", state, events: [] };

  const cost = Math.floor(sq.mortgageValue * 1.1);
  if (player.cash < cost) return { ok: false, error: "Not enough cash", state, events: [] };

  const newState = deepClone(state);
  const p = newState.players[seatIndex];
  p.cash -= cost;
  p.mortgaged = p.mortgaged.filter(x => x !== pos);

  const events: GameEvent[] = [
    makeEvent("unmortgage", seatIndex, [
      `${p.name} unmortgaged ${sq.name} — paid $${cost}`,
    ], { position: pos }),
  ];
  return { ok: true, state: newState, events };
}

// ─── Net Worth ────────────────────────────────────────────────────────────────

function computeNetWorth(player: PlayerState): number {
  let worth = player.cash;
  for (const pos of player.properties) {
    const sq = BOARD[pos];
    if (player.mortgaged.includes(pos)) {
      worth += sq.mortgageValue ?? 0;
    } else {
      worth += sq.price ?? 0;
      const houses = player.houses[pos] ?? 0;
      worth += houses * Math.floor((sq.houseCost ?? 0) / 2);
    }
  }
  return worth;
}

// ─── Game Over Check ──────────────────────────────────────────────────────────

function checkGameOver(state: GameState): void {
  if (state.format === "2v2" && state.teamBySeat) {
    const teamsAlive = [0, 1].filter(team =>
      state.players.some(p => !p.isBankrupt && state.teamBySeat![p.seatIndex] === team),
    );
    if (teamsAlive.length === 1) {
      const winTeam = teamsAlive[0];
      const winner = state.players.find(p => !p.isBankrupt && state.teamBySeat![p.seatIndex] === winTeam);
      if (winner) {
        state.isOver = true;
        state.winnerSeat = winner.seatIndex;
        state.gamePhase = "over";
      }
    }
    return;
  }

  const active = state.players.filter(p => !p.isBankrupt);
  if (active.length === 1) {
    state.isOver = true;
    state.winnerSeat = active[0].seatIndex;
    state.gamePhase = "over";
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

// ─── Trading ──────────────────────────────────────────────────────────────────

// Which properties can a player legally offer in a trade
export function getTradeableProperties(player: { properties: number[]; houses: Record<number, number> }, state: GameState): number[] {
  return player.properties.filter(pos => {
    const sq = BOARD[pos];
    if (!sq.color) return true; // railroads + utilities always tradeable
    const group = COLOR_GROUPS[sq.color] ?? [];
    return !group.some(p => {
      const ownerId = state.ownership[p];
      if (ownerId === undefined) return false;
      return (state.players[ownerId]?.houses[p] ?? 0) > 0;
    });
  });
}

function validateTradeAssets(
  assets: TradeAsset[],
  ownerSeat: number,
  state: GameState,
  label: string,
): string | null {
  const owner = state.players[ownerSeat];
  if (!owner) return `${label}: player not found`;
  let cash = 0;
  let goojfCount = 0;
  for (const a of assets) {
    if (a.type === "cash") {
      if (!a.amount || a.amount <= 0) return `${label}: cash amount must be positive`;
      cash += a.amount;
    } else if (a.type === "property") {
      if (a.position === undefined) return `${label}: missing property`;
      if (!owner.properties.includes(a.position)) return `${label}: you don't own ${BOARD[a.position]?.name}`;
      const sq = BOARD[a.position];
      if (sq.color) {
        const group = COLOR_GROUPS[sq.color] ?? [];
        if (group.some(p => (state.players[state.ownership[p] ?? -1]?.houses[p] ?? 0) > 0))
          return `${label}: sell all houses in ${sq.color.replace("_"," ")} group first`;
      }
    } else if (a.type === "goojf") {
      goojfCount++;
      if (owner.goojfCards < goojfCount) return `${label}: no Get Out of Jail Free card`;
    }
  }
  if (cash > owner.cash) return `${label}: not enough cash ($${owner.cash} available)`;
  return null;
}

// ─── Auction ──────────────────────────────────────────────────────────────────

function nextAuctionSeat(auction: import("./types").AuctionState): number | null {
  const { bidOrder, passed, activeSeat } = auction;
  const idx = bidOrder.indexOf(activeSeat);
  for (let i = 1; i <= bidOrder.length; i++) {
    const next = bidOrder[(idx + i) % bidOrder.length];
    if (!passed.includes(next)) return next;
  }
  return null;
}

function resolveAuction(state: GameState): { state: GameState; events: GameEvent[] } {
  const auction = state.auction!;
  const events: GameEvent[] = [];

  const activePlayers = auction.bidOrder.filter(s => !auction.passed.includes(s));

  if (activePlayers.length === 1 && auction.highBid > 0) {
    // One bidder left — they win
    const winnerSeat = activePlayers[0];
    const winner = state.players[winnerSeat];
    const sq = BOARD[auction.position];
    winner.cash -= auction.highBid;
    winner.properties.push(auction.position);
    winner.purchasePrices = { ...winner.purchasePrices, [auction.position]: auction.highBid };
    state.ownership[auction.position] = winnerSeat;
    state.auction = undefined;
    state.turnPhase = "post_roll";
    events.push(makeEvent("auction_won", winnerSeat, [
      `${winner.name} won the auction for ${sq.name} — paid $${auction.highBid}`,
    ], { position: auction.position, price: auction.highBid }));
  } else if (activePlayers.length === 0 || (activePlayers.length === 1 && auction.highBid === 0)) {
    // No bids — property stays unowned, auction over
    const sq = BOARD[auction.position];
    state.auction = undefined;
    state.turnPhase = "post_roll";
    events.push(makeEvent("auction_no_sale", null, [
      `No bids for ${sq.name} — property remains unowned`,
    ], { position: auction.position }));
  }

  return { state, events };
}

function doAuctionBid(state: GameState, seatIndex: number, amount: number): ActionResult {
  if (state.turnPhase !== "auction" || !state.auction) {
    return { ok: false, error: "No active auction", state, events: [] };
  }
  if (state.auction.activeSeat !== seatIndex) {
    return { ok: false, error: "Not your turn to bid", state, events: [] };
  }
  if (state.auction.passed.includes(seatIndex)) {
    return { ok: false, error: "You already passed", state, events: [] };
  }

  const player = state.players[seatIndex];
  const minBid = state.auction.highBid + 1;

  if (!amount || amount < minBid) {
    return { ok: false, error: `Minimum bid is $${minBid}`, state, events: [] };
  }
  if (player.cash < amount) {
    return { ok: false, error: "Not enough cash", state, events: [] };
  }

  const newState = deepClone(state);
  const auction = newState.auction!;
  const sq = BOARD[auction.position];
  auction.highBid = amount;
  auction.highBidder = seatIndex;

  // Advance to next active bidder
  const next = nextAuctionSeat(auction);
  const events: GameEvent[] = [makeEvent("auction_bid", seatIndex, [
    `${player.name} bids $${amount} for ${sq.name}`,
  ], { position: auction.position, amount, bidder: seatIndex })];

  if (next === null || next === seatIndex) {
    // Everyone else has passed — this bidder wins
    const { state: s2, events: e2 } = resolveAuction(newState);
    return { ok: true, state: s2, events: [...events, ...e2] };
  }

  auction.activeSeat = next;
  return { ok: true, state: newState, events };
}

function doAuctionPass(state: GameState, seatIndex: number): ActionResult {
  if (state.turnPhase !== "auction" || !state.auction) {
    return { ok: false, error: "No active auction", state, events: [] };
  }
  if (state.auction.activeSeat !== seatIndex) {
    return { ok: false, error: "Not your turn to bid", state, events: [] };
  }

  const newState = deepClone(state);
  const auction = newState.auction!;
  const sq = BOARD[auction.position];
  auction.passed.push(seatIndex);

  const events: GameEvent[] = [makeEvent("auction_pass", seatIndex, [
    `${state.players[seatIndex].name} passed on ${sq.name}`,
  ], { position: auction.position })];

  // Check if auction should resolve
  const remaining = auction.bidOrder.filter(s => !auction.passed.includes(s));

  if (remaining.length <= 1) {
    const { state: s2, events: e2 } = resolveAuction(newState);
    return { ok: true, state: s2, events: [...events, ...e2] };
  }

  const next = nextAuctionSeat(auction);
  if (next === null) {
    const { state: s2, events: e2 } = resolveAuction(newState);
    return { ok: true, state: s2, events: [...events, ...e2] };
  }
  auction.activeSeat = next;
  return { ok: true, state: newState, events };
}

// ─── Pending Payment (rent owed when cash-poor) ───────────────────────────────

function doPayDebt(state: GameState, seatIndex: number): ActionResult {
  if (state.turnPhase !== "pending_payment" || !state.pendingPayment) {
    return { ok: false, error: "No payment pending", state, events: [] };
  }
  const payment = state.pendingPayment;
  const player = state.players[seatIndex];
  if (player.cash < payment.amount) {
    return { ok: false, error: "Still not enough cash — sell or mortgage first", state, events: [] };
  }

  const newState = deepClone(state);
  newState.players[seatIndex].cash -= payment.amount;
  if (payment.toSeat !== null) newState.players[payment.toSeat].cash += payment.amount;
  newState.pendingPayment = undefined;
  newState.turnPhase = "post_roll";

  return { ok: true, state: newState, events: [makeEvent("pay_debt", seatIndex, [
    `${player.name} paid $${payment.amount}${payment.toSeat !== null ? ` to ${state.players[payment.toSeat]?.name}` : " to the bank"}`,
  ], { amount: payment.amount })] };
}

function doDeclare(state: GameState, seatIndex: number): ActionResult {
  const newState = deepClone(state);
  const player = newState.players[seatIndex];
  const payment = newState.pendingPayment;

  const partner = partnerSeat(newState.teamBySeat, newState.players, seatIndex);
  const creditorSeat = payment?.toSeat ?? null;
  const transferSeat =
    partner !== null && (creditorSeat === null || newState.teamBySeat?.[creditorSeat] === newState.teamBySeat?.[seatIndex])
      ? partner
      : creditorSeat;

  if (transferSeat !== null && transferSeat !== undefined) {
    const recipient = newState.players[transferSeat];
    recipient.cash += player.cash;
    for (const pos of player.properties) {
      recipient.properties.push(pos);
      newState.ownership[pos] = transferSeat;
      const houses = player.houses[pos] ?? 0;
      if (houses > 0) {
        recipient.houses[pos] = (recipient.houses[pos] ?? 0) + houses;
        player.houses[pos] = 0;
      }
    }
    recipient.goojfCards += player.goojfCards;
    if (partner === transferSeat && partner !== seatIndex) {
      // partnership transfer logged below
    }
  }

  player.cash = 0;
  player.properties = [];
  player.houses = {};
  player.mortgaged = [];
  player.goojfCards = 0;
  player.isBankrupt = true;
  newState.pendingPayment = undefined;
  newState.turnPhase = "post_roll";

  const events: GameEvent[] = [makeEvent("bankruptcy", seatIndex, [
    partner !== null && transferSeat === partner
      ? `${player.name} declared bankruptcy — assets transferred to ${newState.players[partner]?.name}!`
      : `${player.name} declared bankruptcy and is out of the game!`,
  ], {})];

  checkGameOver(newState);
  if (newState.isOver) {
    events.push(makeEvent("game_end", null, [
      `Game over! ${newState.players[newState.winnerSeat!]?.name} wins!`,
    ], { winnerSeat: newState.winnerSeat }));
  }

  return { ok: true, state: newState, events };
}

function doTradeCreate(state: GameState, fromSeat: number, params: Record<string, unknown>): ActionResult {
  // Trades are only allowed during a player's pre_roll or post_roll turn
  if (state.currentSeat !== fromSeat) return { ok: false, error: "Can only propose trades on your turn", state, events: [] };
  if (state.turnPhase !== "pre_roll" && state.turnPhase !== "post_roll") {
    return { ok: false, error: "Trades can only be proposed before or after rolling", state, events: [] };
  }

  const toSeat = params.toSeat as number;
  const offered = (params.offered ?? []) as TradeAsset[];
  const requested = (params.requested ?? []) as TradeAsset[];

  if (toSeat === fromSeat) return { ok: false, error: "Cannot trade with yourself", state, events: [] };
  const toPlayer = state.players[toSeat];
  if (!toPlayer || toPlayer.isBankrupt) return { ok: false, error: "Cannot trade with that player", state, events: [] };
  if (offered.length === 0 && requested.length === 0) return { ok: false, error: "Trade cannot be empty", state, events: [] };

  const errFrom = validateTradeAssets(offered, fromSeat, state, "Offer");
  if (errFrom) return { ok: false, error: errFrom, state, events: [] };
  const errTo = validateTradeAssets(requested, toSeat, state, "Request");
  if (errTo) return { ok: false, error: errTo, state, events: [] };

  const newState = deepClone(state);
  const trade: TradeOffer = {
    id: `trade_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
    fromSeat, toSeat, offered, requested,
    status: "pending",
    createdAt: Date.now(),
  };
  newState.pendingTrades.push(trade);

  const offeredStr = describeAssets(offered);
  const requestedStr = describeAssets(requested);
  const from = state.players[fromSeat];
  const events: GameEvent[] = [makeEvent("trade_offer", fromSeat, [
    `${from.name} offered [${offeredStr}] to ${toPlayer.name} for [${requestedStr}]`,
  ], { trade })];

  return { ok: true, state: newState, events };
}

function doTradeResponse(state: GameState, responderSeat: number, accept: boolean, tradeId: string): ActionResult {
  const trade = state.pendingTrades.find(t => t.id === tradeId && t.status === "pending");
  if (!trade) return { ok: false, error: "Trade not found or already resolved", state, events: [] };
  if (trade.toSeat !== responderSeat && trade.fromSeat !== responderSeat)
    return { ok: false, error: "Not your trade", state, events: [] };

  const newState = deepClone(state);
  const tradeInState = newState.pendingTrades.find(t => t.id === tradeId)!;

  if (!accept) {
    tradeInState.status = "rejected";
    const rejector = state.players[responderSeat];
    return { ok: true, state: newState, events: [makeEvent("trade_rejected", responderSeat, [
      `${rejector.name} rejected the trade offer`,
    ], { trade })] };
  }

  // Revalidate before executing
  const errFrom = validateTradeAssets(trade.offered, trade.fromSeat, newState, "Offer");
  if (errFrom) return { ok: false, error: `Trade no longer valid: ${errFrom}`, state, events: [] };
  const errTo = validateTradeAssets(trade.requested, trade.toSeat, newState, "Request");
  if (errTo) return { ok: false, error: `Trade no longer valid: ${errTo}`, state, events: [] };

  // Execute trade
  const from = newState.players[trade.fromSeat];
  const to = newState.players[trade.toSeat];

  function transferAssets(assets: TradeAsset[], giverSeat: number, receiverSeat: number) {
    const giver = newState.players[giverSeat];
    const receiver = newState.players[receiverSeat];
    for (const a of assets) {
      if (a.type === "cash") { giver.cash -= a.amount!; receiver.cash += a.amount!; }
      else if (a.type === "property") {
        const pos = a.position!;
        giver.properties = giver.properties.filter(p => p !== pos);
        receiver.properties.push(pos);
        // Transfer purchase price history with the property
        const paidPrice = giver.purchasePrices?.[pos];
        if (paidPrice !== undefined) {
          receiver.purchasePrices = { ...receiver.purchasePrices, [pos]: paidPrice };
        }
        newState.ownership[pos] = receiverSeat;
        // Transfer mortgage status
        if (giver.mortgaged.includes(pos)) {
          giver.mortgaged = giver.mortgaged.filter(p => p !== pos);
          receiver.mortgaged.push(pos);
        }
      } else if (a.type === "goojf") { giver.goojfCards--; receiver.goojfCards++; }
    }
  }

  transferAssets(trade.offered, trade.fromSeat, trade.toSeat);
  transferAssets(trade.requested, trade.toSeat, trade.fromSeat);
  tradeInState.status = "accepted";

  const offeredStr = describeAssets(trade.offered);
  const requestedStr = describeAssets(trade.requested);
  const events: GameEvent[] = [makeEvent("trade_accepted", responderSeat, [
    `Trade: ${from.name} gives [${offeredStr}] ← gets [${requestedStr}] from ${to.name}`,
  ], { trade })];

  return { ok: true, state: newState, events };
}

function doTradeCancel(state: GameState, seatIndex: number, tradeId: string): ActionResult {
  const trade = state.pendingTrades.find(t => t.id === tradeId && t.status === "pending");
  if (!trade) return { ok: false, error: "Trade not found", state, events: [] };
  if (trade.fromSeat !== seatIndex) return { ok: false, error: "Not your offer", state, events: [] };
  const newState = deepClone(state);
  newState.pendingTrades.find(t => t.id === tradeId)!.status = "cancelled";
  return { ok: true, state: newState, events: [makeEvent("trade_cancelled", seatIndex, [
    `${state.players[seatIndex].name} cancelled their trade offer`,
  ], { tradeId })] };
}

// ─── Trade Evaluation (bot) ───────────────────────────────────────────────────

const BOT_PERSONALITIES: Record<string, { threshold: number; monoPenalty: number; monoBonus: number; cashWeight: number }> = {
  Elizabeth: { threshold: 1.02, monoPenalty: 500, monoBonus: 600, cashWeight: 1.0 },
  Morgan:    { threshold: 0.88, monoPenalty: 200, monoBonus: 900, cashWeight: 0.7 },
  Caroline:  { threshold: 1.15, monoPenalty: 400, monoBonus: 300, cashWeight: 1.5 },
  Benjamin:  { threshold: 1.10, monoPenalty: 600, monoBonus: 500, cashWeight: 1.2 },
  Victoria:  { threshold: 1.05, monoPenalty: 450, monoBonus: 550, cashWeight: 1.1 },
  Theodore:  { threshold: 0.95, monoPenalty: 300, monoBonus: 700, cashWeight: 0.9 },
  Isabelle:  { threshold: 1.08, monoPenalty: 550, monoBonus: 450, cashWeight: 1.3 },
  Maximilian:{ threshold: 0.92, monoPenalty: 250, monoBonus: 750, cashWeight: 0.8 },
};

function assetEstimatedValue(asset: TradeAsset, ownerSeat: number, state: GameState, cashWeight: number): number {
  if (asset.type === "cash") return (asset.amount ?? 0) * cashWeight;
  if (asset.type === "goojf") return 55;
  if (asset.type === "property" && asset.position !== undefined) {
    const sq = BOARD[asset.position];
    if (!sq.price) return 0;
    let val = sq.price * 0.55;
    if (sq.rent) val += sq.rent[0] * 8;
    if (state.players[ownerSeat]?.mortgaged.includes(asset.position)) val *= 0.55;
    return val;
  }
  return 0;
}

export function evaluateTradeForBot(
  state: GameState,
  botSeat: number,
  trade: TradeOffer,
): { decision: "accept" | "reject"; reason: string } {
  const bot = state.players[botSeat];
  const baseName = bot.name.split(" ")[0];
  const p = BOT_PERSONALITIES[baseName] ?? BOT_PERSONALITIES["Elizabeth"];

  const isRecipient = trade.toSeat === botSeat;
  const botGives = isRecipient ? trade.requested : trade.offered;
  const botReceives = isRecipient ? trade.offered : trade.requested;
  const humanSeat = isRecipient ? trade.fromSeat : trade.toSeat;
  const humanPlayer = state.players[humanSeat];

  const given = botGives.reduce((s, a) => s + assetEstimatedValue(a, botSeat, state, p.cashWeight), 0);
  const received = botReceives.reduce((s, a) => s + assetEstimatedValue(a, humanSeat, state, p.cashWeight), 0);

  // Penalty: does bot's gift complete human's color group?
  let monoPenalty = 0;
  for (const a of botGives) {
    if (a.type !== "property" || a.position === undefined) continue;
    const sq = BOARD[a.position];
    if (!sq.color) continue;
    const group = COLOR_GROUPS[sq.color] ?? [];
    const humanOwnsAfter = group.filter(pos =>
      humanPlayer.properties.includes(pos) || botGives.some(x => x.type === "property" && x.position === pos)
    ).length;
    if (humanOwnsAfter === group.length) monoPenalty += p.monoPenalty;
  }

  // Bonus: does bot complete a group by receiving?
  let monoBonus = 0;
  for (const a of botReceives) {
    if (a.type !== "property" || a.position === undefined) continue;
    const sq = BOARD[a.position];
    if (!sq.color) continue;
    const group = COLOR_GROUPS[sq.color] ?? [];
    const botOwnsAfter = group.filter(pos =>
      bot.properties.includes(pos) || botReceives.some(x => x.type === "property" && x.position === pos)
    ).length;
    if (botOwnsAfter === group.length) monoBonus += p.monoBonus;
  }

  const effectiveGiven = given + monoPenalty;
  const effectiveReceived = received + monoBonus;
  const ratio = effectiveGiven > 0 ? effectiveReceived / effectiveGiven : 2.0;

  if (ratio >= p.threshold) {
    const reason = monoBonus > 0
      ? `${bot.name} accepted — completes a color group.`
      : received > given ? `${bot.name} accepted — favorable trade.`
      : `${bot.name} accepted.`;
    return { decision: "accept", reason };
  } else {
    const reason = monoPenalty > 0
      ? `${bot.name} rejected — that would give you a complete set.`
      : given > received * 1.3 ? `${bot.name} rejected — not enough value offered.`
      : `${bot.name} rejected.`;
    return { decision: "reject", reason };
  }
}

// ─── Trade Helpers ────────────────────────────────────────────────────────────

function describeAssets(assets: TradeAsset[]): string {
  return assets.map(a => {
    if (a.type === "cash") return `$${a.amount}`;
    if (a.type === "goojf") return "GOOJF";
    if (a.type === "property" && a.position !== undefined) return BOARD[a.position]?.name ?? "?";
    return "?";
  }).join(", ") || "nothing";
}

export function tradeImpactText(
  trade: TradeOffer,
  viewingSeat: number,
  state: GameState,
): { gives: string[]; receives: string[]; warnings: string[] } {
  const isFrom = trade.fromSeat === viewingSeat;
  const myAssets = isFrom ? trade.offered : trade.requested;
  const theirAssets = isFrom ? trade.requested : trade.offered;
  const theirSeat = isFrom ? trade.toSeat : trade.fromSeat;
  const me = state.players[viewingSeat];

  // Always display from recipient's POV: "They give you" = sender's offer, "You give them" = recipient's ask
  const senderOffers = isFrom ? myAssets : theirAssets;  // trade.offered
  const recipientGives = isFrom ? theirAssets : myAssets; // trade.requested
  const senderPlayer = state.players[trade.fromSeat];
  const recipientPlayer = state.players[trade.toSeat];

  const gives = senderOffers.map(a => {
    if (a.type === "cash") return `$${a.amount?.toLocaleString()} cash`;
    if (a.type === "goojf") return "Get Out of Jail Free card";
    if (a.type === "property" && a.position !== undefined) {
      const sq = BOARD[a.position];
      const mort = senderPlayer?.mortgaged.includes(a.position);
      return `${sq.name}${mort ? " (mortgaged — you pay 10% to unmortgage)" : ""}`;
    }
    return "?";
  });

  const receives = recipientGives.map(a => {
    if (a.type === "cash") return `$${a.amount?.toLocaleString()} cash`;
    if (a.type === "goojf") return "Get Out of Jail Free card";
    if (a.type === "property" && a.position !== undefined) {
      const sq = BOARD[a.position];
      const mort = recipientPlayer?.mortgaged.includes(a.position);
      return `${sq.name}${mort ? " (mortgaged)" : ""}`;
    }
    return "?";
  });

  const warnings: string[] = [];
  // Check if trade completes a color group for either party (account for properties given away)
  for (const a of theirAssets) {
    if (a.type !== "property" || a.position === undefined) continue;
    const sq = BOARD[a.position];
    if (!sq.color) continue;
    const group = COLOR_GROUPS[sq.color] ?? [];
    const meOwnsAfter = group.filter(pos =>
      (me.properties.includes(pos) && !myAssets.some(x => x.type === "property" && x.position === pos)) ||
      theirAssets.some(x => x.type === "property" && x.position === pos)
    ).length;
    if (meOwnsAfter === group.length) warnings.push(`You complete the ${sq.color.replace("_"," ")} color group!`);
  }
  for (const a of myAssets) {
    if (a.type !== "property" || a.position === undefined) continue;
    const sq = BOARD[a.position];
    if (!sq.color) continue;
    const group = COLOR_GROUPS[sq.color] ?? [];
    const them = state.players[theirSeat];
    const themOwnsAfter = group.filter(pos =>
      (them?.properties.includes(pos) && !theirAssets.some(x => x.type === "property" && x.position === pos)) ||
      myAssets.some(x => x.type === "property" && x.position === pos)
    ).length;
    if (themOwnsAfter === group.length) warnings.push(`⚠ This gives ${state.players[theirSeat]?.name} a complete ${sq.color.replace("_"," ")} group!`);
  }

  return { gives, receives, warnings };
}

function makeEvent(
  type: string,
  seatIndex: number | null,
  log: string[],
  extra: Record<string, unknown>,
): GameEvent {
  return {
    type,
    seq: 0,
    seatIndex,
    log,
    availableActions: [],
    ...extra,
  };
}

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}
