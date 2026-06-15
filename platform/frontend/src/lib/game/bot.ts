import type { GameState, AvailableAction, TradeAsset } from "./types";
import { getAvailableActions, getTradeableProperties, evaluateTradeForBot } from "./engine";
import { BOARD, COLOR_GROUPS, colorGroupOf } from "./board";

// ─── Markov-derived property value scores ─────────────────────────────────────
// Computed from: landing_probability × rent_at_3_houses / price
// Orange group is #1 due to jail proximity; light blue excellent ROI; dark blue high absolute.
const PROPERTY_VALUE: Record<number, number> = {
  1: 1.1, 3: 1.3,              // purple  — cheap, low traffic
  6: 2.8, 8: 2.5, 9: 2.6,     // light blue — great ROI
  11: 3.2, 13: 2.9, 14: 3.1,  // pink
  16: 4.6, 18: 4.3, 19: 4.9,  // orange — BEST (jail proximity)
  21: 3.9, 23: 3.8, 24: 4.3,  // red — excellent
  26: 3.3, 27: 3.1, 29: 3.6,  // yellow
  31: 2.9, 32: 2.9, 34: 3.1,  // green
  37: 3.6, 39: 4.1,            // dark blue — high rent, lower probability
  5: 3.0, 15: 3.0, 25: 3.2, 35: 2.8, // railroads — scale with ownership
  12: 1.0, 28: 1.0,            // utilities — weak
};

function propertyScore(pos: number, player: GameState["players"][0], _state: GameState): number {
  const base = PROPERTY_VALUE[pos] ?? 2.0;
  const sq = BOARD[pos];
  if (!sq.color) return base;
  // Bonus for set completion potential
  const group = COLOR_GROUPS[sq.color] ?? [];
  const alreadyOwn = group.filter(p => player.properties.includes(p)).length;
  const setBonus = alreadyOwn === group.length - 1 ? 2.5 : alreadyOwn > 0 ? 1.4 : 1.0;
  return base * setBonus;
}

// ─── Main bot decision ────────────────────────────────────────────────────────

export function chooseBotAction(
  state: GameState,
  seatIndex: number,
  aggression = 1.0, // 0.5 (cautious) → 1.5 (aggressive), loaded from DB
): { action: string; params: Record<string, unknown> } | null {
  const actions = getAvailableActions(state, seatIndex);
  if (!actions.length) return null;

  const player = state.players[seatIndex];
  const cashBuffer = Math.max(50, Math.round(120 * (2 - aggression))); // 50–170

  // ── Jail decisions ─────────────────────────────────────────────────────────
  const dangerIndex = computeBoardDanger(state, seatIndex);
  const payBail = actions.find(a => a.id === "pay_bail" && !a.disabled);
  const useGoojf = actions.find(a => a.id === "use_goojf" && !a.disabled);
  const rollInJail = actions.find(a => a.id === "roll_dice" && player.inJail);

  if (player.inJail) {
    const stayInJailThreshold = 180 * aggression;
    const lateGame = dangerIndex > stayInJailThreshold;

    if ((player.jailTurns ?? 0) >= 3) {
      // Forced out: use GOOJF if available (save cash), otherwise pay
      if (useGoojf) return { action: "use_goojf", params: {} };
      if (payBail) return { action: "pay_bail", params: {} };
    }

    if (lateGame) {
      // Stay in jail — safe from high rents. Roll for doubles for free.
      if (rollInJail) return { action: "roll_dice", params: {} };
    } else {
      // Early/mid game: escape jail to buy properties
      if (useGoojf) return { action: "use_goojf", params: {} };
      if (payBail && player.cash - 50 > cashBuffer) return { action: "pay_bail", params: {} };
      if (rollInJail) return { action: "roll_dice", params: {} };
    }
  }

  // ── Buy property ────────────────────────────────────────────────────────────
  const buyAction = actions.find(a => a.id === "buy_property" && !a.disabled);
  if (buyAction) {
    const pos = player.position;
    const sq = BOARD[pos];
    const score = propertyScore(pos, player, state);
    // Buy if score is high enough and we can afford it safely
    const buyThreshold = cashBuffer + (sq.price ?? 0);
    if (player.cash >= buyThreshold && score >= 1.5) {
      return { action: "buy_property", params: {} };
    }
    // Always buy monopoly-completing property if cash allows at all
    if (sq.color) {
      const group = COLOR_GROUPS[sq.color] ?? [];
      const alreadyOwn = group.filter(p => player.properties.includes(p)).length;
      if (alreadyOwn === group.length - 1 && player.cash - (sq.price ?? 0) > 50) {
        return { action: "buy_property", params: {} };
      }
    }
    return { action: "decline_property", params: {} };
  }

  // ── Build houses — 3-house sweet spot strategy ─────────────────────────────
  const buildActions = actions.filter(a => a.id === "build_house" && !a.disabled);
  if (buildActions.length > 0) {
    // Prioritize groups with highest value × completion
    const bestBuild = buildActions
      .map(a => {
        const pos = a.params?.position as number;
        const currentHouses = player.houses[pos] ?? 0;
        const sq = BOARD[pos];
        const group = COLOR_GROUPS[sq.color ?? ""] ?? [];
        const ownsAll = group.every(p => player.properties.includes(p));
        // 3-house sweet spot: priority drops after 3
        const housePriority = currentHouses < 3 ? 2.0 : currentHouses === 3 ? 1.0 : 0.6;
        const buildCost = sq.houseCost ?? 100;
        return { action: a, pos, score: (PROPERTY_VALUE[pos] ?? 2) * housePriority, buildCost, ownsAll };
      })
      .filter(b => b.ownsAll && player.cash - b.buildCost > cashBuffer)
      .sort((a, b) => b.score - a.score)[0];

    if (bestBuild) {
      return { action: "build_house", params: bestBuild.action.params ?? {} };
    }
  }

  // ── Mortgage if cash low ────────────────────────────────────────────────────
  if (player.cash < cashBuffer) {
    const mortgageAction = pickBestMortgage(actions, state, seatIndex);
    if (mortgageAction) return mortgageAction;
  }

  // ── Roll dice ───────────────────────────────────────────────────────────────
  if (actions.find(a => a.id === "roll_dice" && !player.inJail)) {
    return { action: "roll_dice", params: {} };
  }

  // ── End turn ────────────────────────────────────────────────────────────────
  if (actions.find(a => a.id === "end_turn")) {
    return { action: "end_turn", params: {} };
  }

  const first = actions.find(a => !a.disabled);
  if (first) return { action: first.id, params: first.params ?? {} };
  return null;
}

function pickBestMortgage(
  actions: AvailableAction[],
  state: GameState,
  seatIndex: number,
): { action: string; params: Record<string, unknown> } | null {
  const mortgageActions = actions.filter(a => a.id === "mortgage");
  if (!mortgageActions.length) return null;
  const player = state.players[seatIndex];
  let best: AvailableAction | null = null;
  let bestScore = Infinity;
  for (const act of mortgageActions) {
    const pos = act.params?.position as number;
    const group = colorGroupOf(pos);
    const ownsAll = group.every(p => player.properties.includes(p));
    const value = PROPERTY_VALUE[pos] ?? 2;
    // Prefer mortgaging: low-value, non-monopoly properties first
    const score = (ownsAll ? 1000 : 0) + value;
    if (score < bestScore) { bestScore = score; best = act; }
  }
  return best ? { action: "mortgage", params: best.params ?? {} } : null;
}

function computeBoardDanger(state: GameState, seatIndex: number): number {
  let danger = 0;
  for (const [posStr, ownerSeat] of Object.entries(state.ownership)) {
    if (Number(ownerSeat) === seatIndex) continue;
    const pos = Number(posStr);
    const sq = BOARD[pos];
    if (!sq.rent) continue;
    const owner = state.players[Number(ownerSeat)];
    const houses = owner.houses[pos] ?? 0;
    const landingProb = (PROPERTY_VALUE[pos] ?? 2) / 5; // approx
    danger += sq.rent[houses] * landingProb;
  }
  return danger;
}

// ─── Bot trade initiation ─────────────────────────────────────────────────────

interface BotTradeProposal { toSeat: number; offered: TradeAsset[]; requested: TradeAsset[] }

function groupCount(player: { properties: number[] }, groupPositions: number[]): number {
  return groupPositions.filter(p => player.properties.includes(p)).length;
}

function orphanScore(bot: { properties: number[] }, pos: number): number {
  const sq = BOARD[pos];
  if (!sq.color) return 0;
  const group = COLOR_GROUPS[sq.color] ?? [];
  return groupCount(bot, group) / group.length;
}

export function findBotTradeOffer(state: GameState, botSeat: number): BotTradeProposal | null {
  const bot = state.players[botSeat];
  if (!bot || bot.isBankrupt || bot.cash < 50) return null;
  if (state.pendingTrades?.some(t => t.fromSeat === botSeat && t.status === "pending")) return null;
  const botTradeable = getTradeableProperties({ properties: bot.properties, houses: bot.houses }, state);
  if (botTradeable.length === 0) return null;

  // Pass 1: Complete a color set (1 property away)
  for (const [, groupPositions] of Object.entries(COLOR_GROUPS)) {
    const botOwns = groupPositions.filter(p => bot.properties.includes(p));
    const missing = groupPositions.filter(p => !bot.properties.includes(p));
    if (missing.length !== 1 || botOwns.length === 0) continue;
    const neededPos = missing[0];
    const neededOwnerId = state.ownership[neededPos];
    if (neededOwnerId === undefined || neededOwnerId === botSeat) continue;
    const owner = state.players[neededOwnerId];
    if (!owner || owner.isBankrupt) continue;
    const ownerTradeable = getTradeableProperties({ properties: owner.properties, houses: owner.houses }, state);
    if (!ownerTradeable.includes(neededPos)) continue;
    const neededValue = (BOARD[neededPos].price ?? 0) * 0.65;
    const givePos = botTradeable
      .filter(p => p !== neededPos && (() => { const sq = BOARD[p]; if (!sq.color) return true; const g = COLOR_GROUPS[sq.color] ?? []; return groupCount(bot, g) < g.length - 1; })())
      .sort((a, b) => orphanScore(bot, a) - orphanScore(bot, b))[0] ?? null;
    const offered: TradeAsset[] = [];
    const requested: TradeAsset[] = [{ type: "property", position: neededPos }];
    const giveValue = givePos !== null ? (BOARD[givePos].price ?? 0) * 0.65 : 0;
    const cashTop = Math.max(0, Math.floor(neededValue - giveValue + 40));
    if (givePos !== null) offered.push({ type: "property", position: givePos });
    if (cashTop > 0 && bot.cash - cashTop > 200) offered.push({ type: "cash", amount: cashTop });
    if (offered.length === 0) {
      const cashOnly = Math.floor(neededValue * 1.2);
      if (bot.cash - cashOnly < 200) continue;
      offered.push({ type: "cash", amount: cashOnly });
    }
    const sim = { id: "sim", fromSeat: botSeat, toSeat: neededOwnerId, offered, requested, status: "pending" as const, createdAt: Date.now() };
    const { decision } = evaluateTradeForBot(state, neededOwnerId, sim);
    if (decision === "reject") continue;
    return { toSeat: neededOwnerId, offered, requested };
  }

  // Pass 2: Consolidation swaps
  for (const [, groupPositions] of Object.entries(COLOR_GROUPS)) {
    const botOwned = groupCount(bot, groupPositions);
    if (botOwned === 0 || botOwned === groupPositions.length) continue;
    const needed = groupPositions.filter(p => !bot.properties.includes(p));
    for (const neededPos of needed) {
      const neededOwnerId = state.ownership[neededPos];
      if (neededOwnerId === undefined || neededOwnerId === botSeat) continue;
      const owner = state.players[neededOwnerId];
      if (!owner || owner.isBankrupt) continue;
      const ownerTradeable = getTradeableProperties({ properties: owner.properties, houses: owner.houses }, state);
      if (!ownerTradeable.includes(neededPos)) continue;
      const givePos = botTradeable
        .filter(p => {
          if (p === neededPos) return false;
          const sq = BOARD[p];
          if (!sq.color) return orphanScore(bot, p) < 0.4;
          const g = COLOR_GROUPS[sq.color] ?? [];
          return groupCount(bot, g) < g.length - 1;
        })
        .sort((a, b) => orphanScore(bot, a) - orphanScore(bot, b))[0] ?? null;
      if (givePos === null) continue;
      const neededVal = (BOARD[neededPos].price ?? 0) * 0.65;
      const giveVal = (BOARD[givePos].price ?? 0) * 0.65;
      const cashTop = Math.max(0, Math.floor(neededVal - giveVal + 20));
      const offered: TradeAsset[] = [{ type: "property", position: givePos }];
      const requested: TradeAsset[] = [{ type: "property", position: neededPos }];
      if (cashTop > 0 && bot.cash - cashTop > 200) offered.push({ type: "cash", amount: cashTop });
      const sim = { id: "sim", fromSeat: botSeat, toSeat: neededOwnerId, offered, requested, status: "pending" as const, createdAt: Date.now() };
      const { decision } = evaluateTradeForBot(state, neededOwnerId, sim);
      if (decision === "reject") continue;
      return { toSeat: neededOwnerId, offered, requested };
    }
  }

  return null;
}
