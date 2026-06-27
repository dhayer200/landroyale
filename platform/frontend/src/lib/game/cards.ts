import type { GameState, PlayerState, GameEvent } from "./types";
import { nearestRailroad, nearestUtility } from "./board";
import { goSalaryAmount, payToBank, rulesOf } from "./gameRules";

export interface CardEffect {
  type: "advance" | "advance_nearest_railroad" | "advance_nearest_utility" |
        "go_to_jail" | "collect" | "pay" | "pay_per_player" |
        "collect_per_player" | "repairs" | "back_3" | "goojf";
  amount?: number;
  destination?: number;
  houseCost?: number;
  hotelCost?: number;
  description: string;
}

export interface Card {
  id: string;
  text: string;
  effect: CardEffect;
}

export const CHANCE_CARDS: Card[] = [
  { id: "c1",  text: "Advance to The Grand Plaza",                                              effect: { type: "advance", destination: 39, description: "Advance to The Grand Plaza" } },
  { id: "c2",  text: "Advance to Start — Collect $200",                                         effect: { type: "advance", destination: 0,  description: "Advance to Start" } },
  { id: "c3",  text: "Advance to Midtown Boulevard — If you pass Start, collect $200",          effect: { type: "advance", destination: 24, description: "Advance to Midtown Blvd" } },
  { id: "c4",  text: "Advance to Harbor View — If you pass Start, collect $200",                effect: { type: "advance", destination: 11, description: "Advance to Harbor View" } },
  { id: "c5",  text: "Advance to the nearest Rail Line — pay double rent",                      effect: { type: "advance_nearest_railroad", description: "Advance to nearest Rail Line" } },
  { id: "c6",  text: "Advance to the nearest Rail Line — pay double rent",                      effect: { type: "advance_nearest_railroad", description: "Advance to nearest Rail Line" } },
  { id: "c7",  text: "Advance to the nearest Utility — pay 10× your dice roll",                 effect: { type: "advance_nearest_utility", description: "Advance to nearest Utility" } },
  { id: "c8",  text: "The city pays you a dividend of $50",                                     effect: { type: "collect", amount: 50,  description: "Collect $50 dividend" } },
  { id: "c9",  text: "Get Out of Jail Free",                                                      effect: { type: "goojf", description: "Get Out of Jail Free" } },
  { id: "c10", text: "Go Back 3 Spaces",                                                        effect: { type: "back_3", description: "Go back 3 spaces" } },
  { id: "c11", text: "Go to Jail — Go directly to jail, do not pass Go, do not collect $200",   effect: { type: "go_to_jail", description: "Go to Jail" } },
  { id: "c12", text: "General repairs on all properties — pay $25 per house, $100 per hotel",   effect: { type: "repairs", houseCost: 25, hotelCost: 100, description: "Pay $25/house $100/hotel" } },
  { id: "c13", text: "City surcharge — pay $15",                                                effect: { type: "pay", amount: 15,  description: "Pay $15 surcharge" } },
  { id: "c14", text: "Take the North Line — If you pass Start, collect $200",                   effect: { type: "advance", destination: 5, description: "Advance to North Line" } },
  { id: "c15", text: "Elected District Chair — Pay each player $50",                            effect: { type: "pay_per_player", amount: 50, description: "Pay each player $50" } },
  { id: "c16", text: "Your development loan matures — Collect $150",                            effect: { type: "collect", amount: 150, description: "Collect $150" } },
];

export const COMMUNITY_CHEST_CARDS: Card[] = [
  { id: "cc1",  text: "Advance to Start — Collect $200",                                        effect: { type: "advance", destination: 0, description: "Advance to Start" } },
  { id: "cc2",  text: "City fund error in your favor — Collect $200",                           effect: { type: "collect", amount: 200, description: "Collect $200 city fund error" } },
  { id: "cc3",  text: "Contractor fees — Pay $50",                                              effect: { type: "pay", amount: 50,  description: "Pay $50 contractor fees" } },
  { id: "cc4",  text: "Investment payout — Collect $50",                                        effect: { type: "collect", amount: 50,  description: "Collect $50 investment payout" } },
  { id: "cc5",  text: "Get Out of Jail Free",                                                     effect: { type: "goojf", description: "Get Out of Jail Free" } },
  { id: "cc6",  text: "Go to Jail — Go directly to jail",                                        effect: { type: "go_to_jail", description: "Go to Jail" } },
  { id: "cc7",  text: "Property showcase night — Collect $50 from every player",                effect: { type: "collect_per_player", amount: 50, description: "Collect $50 from each player" } },
  { id: "cc8",  text: "Escrow account matures — Receive $100",                                  effect: { type: "collect", amount: 100, description: "Collect $100 escrow" } },
  { id: "cc9",  text: "Property tax refund — Collect $20",                                      effect: { type: "collect", amount: 20,  description: "Collect $20 tax refund" } },
  { id: "cc10", text: "Grand opening of your new property — Collect $10 from every player",     effect: { type: "collect_per_player", amount: 10, description: "Collect $10 from each player" } },
  { id: "cc11", text: "Portfolio insurance matures — Collect $100",                             effect: { type: "collect", amount: 100, description: "Collect $100 insurance" } },
  { id: "cc12", text: "Zoning permit fees — Pay $100",                                          effect: { type: "pay", amount: 100, description: "Pay $100 zoning fees" } },
  { id: "cc13", text: "Urban planning assessment — Pay $150",                                   effect: { type: "pay", amount: 150, description: "Pay $150 assessment" } },
  { id: "cc14", text: "Receive $25 land consultancy fee",                                       effect: { type: "collect", amount: 25,  description: "Collect $25 consultancy" } },
  { id: "cc15", text: "Street renovation assessment — $40 per house, $115 per hotel",           effect: { type: "repairs", houseCost: 40, hotelCost: 115, description: "Pay $40/house $115/hotel" } },
  { id: "cc16", text: "Best development award — Collect $10",                                   effect: { type: "collect", amount: 10,  description: "Collect $10 award" } },
];

export function shuffleDeck(cards: Card[], seed?: number): Card[] {
  const arr = [...cards];
  let s = seed ?? Math.floor(Math.random() * 0xFFFFFFFF);
  function rand() {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function applyCardEffect(
  card: Card,
  state: GameState,
  player: PlayerState,
  _diceRoll: number,
): {
  state: GameState;
  events: GameEvent[];
  advancedTo?: number;
  doubleRailroadRent?: boolean;
  tenxUtilityRent?: boolean;
} {
  const ef = card.effect;
  const activePlayers = state.players.filter(p => !p.isBankrupt);
  const events: GameEvent[] = [];
  let newState = { ...state, players: state.players.map(p => ({ ...p })) };
  const me = newState.players[player.seatIndex];

  switch (ef.type) {
    case "advance": {
      const dest = ef.destination!;
      const passedGo = dest !== 0 && dest < me.position && me.position !== 0;
      if (passedGo) {
        const salary = goSalaryAmount(newState);
        me.cash += salary;
        events.push(makeLogEvent(`${me.name} passed Start — collected $${salary}`));
      }
      me.position = dest;
      return { state: newState, events, advancedTo: dest };
    }
    case "advance_nearest_railroad": {
      const dest = nearestRailroad(me.position);
      const passedGo = dest < me.position;
      if (passedGo) {
        const salary = goSalaryAmount(newState);
        me.cash += salary;
        events.push(makeLogEvent(`${me.name} passed Start — collected $${salary}`));
      }
      me.position = dest;
      return { state: newState, events, advancedTo: dest, doubleRailroadRent: true };
    }
    case "advance_nearest_utility": {
      const dest = nearestUtility(me.position);
      const passedGo = dest < me.position;
      if (passedGo) {
        const salary = goSalaryAmount(newState);
        me.cash += salary;
        events.push(makeLogEvent(`${me.name} passed Start — collected $${salary}`));
      }
      me.position = dest;
      return { state: newState, events, advancedTo: dest, tenxUtilityRent: true };
    }
    case "go_to_jail":
      me.position = 10; me.inJail = true; me.jailTurns = 0; me.consecutiveDoubles = 0;
      return { state: newState, events };
    case "back_3":
      me.position = ((me.position - 3) + 40) % 40;
      return { state: newState, events, advancedTo: me.position };
    case "collect":
      me.cash += ef.amount!;
      return { state: newState, events };
    case "pay": {
      const paid = payToBank(newState, player.seatIndex, ef.amount!);
      if (paid > 0 && rulesOf(newState).freeParkingJackpot) {
        events.push(makeLogEvent(`${me.name} paid $${paid} to Free Parking pot`));
      }
      return { state: newState, events };
    }
    case "pay_per_player": {
      const others = activePlayers.filter(p => p.seatIndex !== me.seatIndex);
      for (const other of others) { const amt = Math.min(ef.amount!, me.cash); me.cash -= amt; newState.players[other.seatIndex].cash += amt; }
      return { state: newState, events };
    }
    case "collect_per_player": {
      const others = activePlayers.filter(p => p.seatIndex !== me.seatIndex);
      for (const other of others) { const amt = Math.min(ef.amount!, newState.players[other.seatIndex].cash); newState.players[other.seatIndex].cash -= amt; me.cash += amt; }
      return { state: newState, events };
    }
    case "repairs": {
      let total = 0;
      for (const pos of me.properties) { const h = me.houses[pos] ?? 0; total += h === 5 ? ef.hotelCost! : h * ef.houseCost!; }
      const paid = payToBank(newState, player.seatIndex, total);
      if (paid > 0 && rulesOf(newState).freeParkingJackpot) {
        events.push(makeLogEvent(`${me.name} paid $${paid} repairs to Free Parking pot`));
      }
      return { state: newState, events };
    }
    case "goojf":
      me.goojfCards++;
      return { state: newState, events };
  }
}

function makeLogEvent(text: string): GameEvent {
  return { type: "_log", seq: 0, seatIndex: null, log: [text], availableActions: [] };
}
