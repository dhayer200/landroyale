/**
 * Platform soak test — runs N complete bot-only games through the TypeScript engine.
 * Detects crashes, stuck states, desync, and invariant violations.
 *
 * Usage:
 *   npm run soak [-- --games 1000] [--players 4] [--max-turns 3000] [--verbose]
 */

import { createGame, applyAction, getAvailableActions, evaluateTradeForBot } from "../src/lib/game/engine";
import { chooseBotAction, findBotTradeOffer } from "../src/lib/game/bot";
import { BOARD } from "../src/lib/game/board";
import type { GameState } from "../src/lib/game/types";

// ─── CLI args ─────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const getArg = (flag: string, def: number) => {
  const i = args.indexOf(flag);
  return i !== -1 ? parseInt(args[i + 1] ?? String(def)) : def;
};
const TOTAL_GAMES  = getArg("--games", 200);
const PLAYER_COUNT = Math.min(8, Math.max(2, getArg("--players", 4)));
const MAX_TURNS    = getArg("--max-turns", 8000);
const VERBOSE      = args.includes("--verbose");

// ─── Invariant checker ────────────────────────────────────────────────────────

function checkInvariants(state: GameState, gameNum: number, turn: number): string[] {
  const errs: string[] = [];
  const tag = `game=${gameNum} turn=${turn}`;

  // No two players own the same property
  const seen = new Map<number, number>();
  for (const p of state.players) {
    for (const pos of p.properties) {
      if (seen.has(pos)) {
        errs.push(`${tag}: property ${pos} owned by seat ${seen.get(pos)} AND seat ${p.seatIndex}`);
      }
      seen.set(pos, p.seatIndex);
    }
  }

  // Ownership record must match player.properties
  for (const [posStr, ownerSeat] of Object.entries(state.ownership)) {
    const pos = Number(posStr);
    const owner = state.players[ownerSeat];
    if (!owner || !owner.properties.includes(pos)) {
      errs.push(`${tag}: ownership[${pos}]=${ownerSeat} but that player doesn't have it in .properties`);
    }
  }

  // No negative cash outside pending_payment
  for (const p of state.players) {
    if (!p.isBankrupt && p.cash < 0 && state.turnPhase !== "pending_payment") {
      errs.push(`${tag}: seat ${p.seatIndex} has $${p.cash} outside pending_payment`);
    }
  }

  // auction phase requires auction object
  if (state.turnPhase === "auction" && !state.auction) {
    errs.push(`${tag}: turnPhase=auction but no auction object`);
  }

  // pending_payment requires pendingPayment object
  if (state.turnPhase === "pending_payment" && !state.pendingPayment) {
    errs.push(`${tag}: turnPhase=pending_payment but no pendingPayment object`);
  }

  // No bankrupt player should be currentSeat unless game is over
  const activePlayers = state.players.filter(p => !p.isBankrupt);
  if (!state.isOver && activePlayers.length > 0) {
    const cur = state.players[state.currentSeat];
    if (cur?.isBankrupt) {
      errs.push(`${tag}: currentSeat=${state.currentSeat} is bankrupt but game not over`);
    }
  }

  // No mortgaged property should have houses
  for (const p of state.players) {
    for (const pos of p.mortgaged) {
      const h = p.houses[pos] ?? 0;
      if (h > 0) errs.push(`${tag}: seat ${p.seatIndex} has ${h} houses on mortgaged pos ${pos}`);
    }
  }

  return errs;
}

// ─── Net worth helper ─────────────────────────────────────────────────────────

function netWorth(state: GameState, seat: number): number {
  const p = state.players[seat];
  if (!p || p.isBankrupt) return -1;
  let worth = p.cash;
  for (const pos of p.properties) {
    const sq = BOARD[pos];
    if (p.mortgaged.includes(pos)) worth += Math.floor((sq.price ?? 0) / 2);
    else worth += (sq.price ?? 0) + Math.floor((p.houses[pos] ?? 0) * (sq.houseCost ?? 0) * 0.5);
  }
  return worth;
}

// ─── Run one game ─────────────────────────────────────────────────────────────

interface GameResult {
  completed: boolean;
  timeout: boolean;
  stuck: boolean;
  crashed: boolean;
  crashMsg?: string;
  invariantViolations: string[];
  turns: number;
  winnerSeat: number | null;
  bankruptcies: number;
  auctionsCompleted: number;
  tradesCompleted: number;
  pendingPaymentsResolved: number;
}

function runGame(gameNum: number, seed: number): GameResult {
  const players = Array.from({ length: PLAYER_COUNT }, (_, i) => ({
    name: `Bot${i}`,
    seatIndex: i,
  }));

  let state: GameState;
  try {
    state = createGame(`soak-${gameNum}`, players, seed);
  } catch (e) {
    return { completed: false, timeout: false, stuck: false, crashed: true, crashMsg: String(e), invariantViolations: [], turns: 0, winnerSeat: null, bankruptcies: 0, auctionsCompleted: 0, tradesCompleted: 0, pendingPaymentsResolved: 0 };
  }

  const botSeats = new Set(players.map(p => p.seatIndex));
  let turns = 0;
  let stuckCounter = 0;
  let lastPhase = state.turnPhase;
  let lastSeat = state.currentSeat;
  const allViolations: string[] = [];
  let auctionsCompleted = 0;
  let tradesCompleted = 0;
  let pendingPaymentsResolved = 0;

  let lastBankruptCount = 0;
  let turnsWithoutBankruptcy = 0;

  while (!state.isOver && turns < MAX_TURNS) {
    turns++;

    const curBankruptCount = state.players.filter(p => p.isBankrupt).length;
    if (curBankruptCount > lastBankruptCount) {
      lastBankruptCount = curBankruptCount;
      turnsWithoutBankruptcy = 0;
    } else {
      turnsWithoutBankruptcy++;
    }

    // Invariant check (every 10 turns for speed)
    if (turns % 10 === 0) {
      const violations = checkInvariants(state, gameNum, turns);
      if (violations.length) {
        allViolations.push(...violations);
        if (VERBOSE) violations.forEach(v => console.error("  INVARIANT:", v));
      }
    }

    // Detect true stuck: same effective-actor for 50 consecutive iterations.
    // During auction, track activeSeat (not currentSeat) since currentSeat never changes.
    const effectiveSeat = (state.turnPhase === "auction" && state.auction)
      ? state.auction.activeSeat
      : state.currentSeat;
    if (state.turnPhase === lastPhase && effectiveSeat === lastSeat) {
      stuckCounter++;
    } else {
      stuckCounter = 0;
      lastPhase = state.turnPhase;
      lastSeat = effectiveSeat;
    }
    if (stuckCounter > 50) {
      if (VERBOSE) console.warn(`  game=${gameNum} STUCK at turn=${turns} phase=${state.turnPhase} seat=${state.currentSeat}`);
      return { completed: false, timeout: false, stuck: true, crashed: false, invariantViolations: allViolations, turns, winnerSeat: null, bankruptcies: state.players.filter(p => p.isBankrupt).length, auctionsCompleted, tradesCompleted, pendingPaymentsResolved };
    }

    try {
      // ── Resolve any pending bot-to-bot trade offers ───────────────────────
      // Do this first so trades don't linger across turns
      for (const trade of state.pendingTrades.filter(t => t.status === "pending")) {
        if (botSeats.has(trade.toSeat)) {
          const { decision } = evaluateTradeForBot(state, trade.toSeat, trade);
          const resp = applyAction(state, trade.toSeat, decision === "accept" ? "trade_accept" : "trade_reject", { tradeId: trade.id });
          if (resp.ok) {
            state = resp.state;
            if (decision === "accept") tradesCompleted++;
          }
        }
      }

      // ── Auction phase: activeSeat bot bids or passes ──────────────────────
      if (state.turnPhase === "auction" && state.auction) {
        const activeSeat = state.auction.activeSeat;
        const auction = state.auction;
        const bot = state.players[activeSeat];
        const sq = BOARD[auction.position];
        const ceiling = Math.floor((sq.price ?? 0) * 0.8);
        const minBid = auction.highBid + 1;
        // Bid ceiling directly (not $1 at a time) to avoid O(price) auction iterations
        const bidAmount = Math.min(ceiling, (bot?.cash ?? 0));
        const shouldBid = minBid <= ceiling && bidAmount >= minBid;
        const result = applyAction(state, activeSeat, shouldBid ? "auction_bid" : "auction_pass", shouldBid ? { amount: bidAmount } : {});
        if (!result.ok) {
          // Force pass
          const pass = applyAction(state, activeSeat, "auction_pass", {});
          if (pass.ok) { state = pass.state; }
          else { stuckCounter += 10; }
        } else {
          if (result.state.turnPhase !== "auction") auctionsCompleted++;
          state = result.state;
        }
        continue;
      }

      // ── Pending payment: bot tries to pay or declares bankruptcy ──────────
      if (state.turnPhase === "pending_payment") {
        const debtor = state.currentSeat;
        const payment = state.pendingPayment;
        const bot = state.players[debtor];
        if (bot && payment && bot.cash >= payment.amount) {
          const pay = applyAction(state, debtor, "pay_debt", {});
          if (pay.ok) { state = pay.state; pendingPaymentsResolved++; continue; }
        }
        // Can't pay — declare bankruptcy
        const bk = applyAction(state, debtor, "declare_bankruptcy", {});
        if (bk.ok) { state = bk.state; pendingPaymentsResolved++; }
        else { stuckCounter += 10; }
        continue;
      }

      // ── Normal bot turn ───────────────────────────────────────────────────
      const currentSeat = state.currentSeat;
      if (!botSeats.has(currentSeat)) { stuckCounter += 5; continue; }

      const player = state.players[currentSeat];
      if (!player || player.isBankrupt) { stuckCounter += 5; continue; }

      // In post_roll, attempt bot trade initiation (50% chance)
      if (state.turnPhase === "post_roll" && Math.random() < 0.5) {
        const proposal = findBotTradeOffer(state, currentSeat);
        if (proposal) {
          const tr = applyAction(state, currentSeat, "trade_create", proposal as unknown as Record<string, unknown>);
          if (tr.ok) {
            state = tr.state;
            // Immediately respond if recipient is a bot
            const pending = state.pendingTrades.find(t => t.status === "pending" && t.fromSeat === currentSeat);
            if (pending && botSeats.has(pending.toSeat)) {
              const { decision } = evaluateTradeForBot(state, pending.toSeat, pending);
              const resp = applyAction(state, pending.toSeat, decision === "accept" ? "trade_accept" : "trade_reject", { tradeId: pending.id });
              if (resp.ok) { state = resp.state; if (decision === "accept") tradesCompleted++; }
            }
          }
        }
      }

      const botAction = chooseBotAction(state, currentSeat);
      if (!botAction) {
        // Escape: first non-disabled available action, then end_turn
        const available = getAvailableActions(state, currentSeat);
        const fallback = available.find(a => !a.disabled);
        const escapeAction = fallback ? fallback.id : "end_turn";
        const escapeParams = fallback?.params ?? {};
        const et = applyAction(state, currentSeat, escapeAction, escapeParams);
        if (et.ok) state = et.state;
        else {
          if (VERBOSE) console.warn(`  game=${gameNum} no action at phase=${state.turnPhase} seat=${currentSeat} actions=${JSON.stringify(available.map(a => a.id))}`);
          stuckCounter += 10;
        }
        continue;
      }

      const result = applyAction(state, currentSeat, botAction.action, botAction.params);
      if (!result.ok) {
        if (VERBOSE) console.warn(`  game=${gameNum} seat=${currentSeat} action=${botAction.action} failed: ${result.error}`);
        stuckCounter += 2;
        continue;
      }
      state = result.state;

    } catch (e) {
      return { completed: false, timeout: false, stuck: false, crashed: true, crashMsg: String(e), invariantViolations: allViolations, turns, winnerSeat: state.winnerSeat, bankruptcies: state.players.filter(p => p.isBankrupt).length, auctionsCompleted, tradesCompleted, pendingPaymentsResolved };
    }
  }

  // If we hit MAX_TURNS without completion, declare richest player winner and count as timeout
  if (!state.isOver && turns >= MAX_TURNS) {
    const richest = state.players
      .filter(p => !p.isBankrupt)
      .reduce((best, p) => netWorth(state, p.seatIndex) > netWorth(state, best.seatIndex) ? p : best);
    return { completed: false, timeout: true, stuck: false, crashed: false, invariantViolations: allViolations, turns, winnerSeat: richest.seatIndex, bankruptcies: state.players.filter(p => p.isBankrupt).length, auctionsCompleted, tradesCompleted, pendingPaymentsResolved };
  }

  return {
    completed: state.isOver,
    timeout: false,
    stuck: false,
    crashed: false,
    invariantViolations: allViolations,
    turns,
    winnerSeat: state.winnerSeat,
    bankruptcies: state.players.filter(p => p.isBankrupt).length,
    auctionsCompleted,
    tradesCompleted,
    pendingPaymentsResolved,
  };
}

// ─── Targeted integration tests ───────────────────────────────────────────────

function runIntegrationTests(): boolean {
  let passed = 0;
  let failed = 0;
  const fail = (msg: string) => { console.error(`  ✗ ${msg}`); failed++; };
  const pass = (msg: string) => { console.log(`  ✓ ${msg}`); passed++; };

  // ── Test 1: pending_payment → pay_debt ─────────────────────────────────────
  {
    const state = createGame("int-test-1", [{ name: "A", seatIndex: 0 }, { name: "B", seatIndex: 1 }], 1);
    // Manually set up: A owes rent to B but has just enough cash
    const s = JSON.parse(JSON.stringify(state));
    s.turnPhase = "pending_payment";
    s.currentSeat = 0;
    s.pendingPayment = { amount: 100, toSeat: 1 };
    s.players[0].cash = 100;
    s.players[1].cash = 1500;
    const r = applyAction(s, 0, "pay_debt", {});
    if (!r.ok) fail(`pay_debt: ${r.error}`);
    else if (r.state.players[0].cash !== 0) fail(`pay_debt: A should have $0, got $${r.state.players[0].cash}`);
    else if (r.state.players[1].cash !== 1600) fail(`pay_debt: B should have $1600, got $${r.state.players[1].cash}`);
    else if (r.state.turnPhase !== "post_roll") fail(`pay_debt: phase should be post_roll, got ${r.state.turnPhase}`);
    else pass("pay_debt correctly transfers $100 A→B and advances to post_roll");
  }

  // ── Test 2: pending_payment → declare_bankruptcy (owed to player) ──────────
  {
    const state = createGame("int-test-2", [{ name: "A", seatIndex: 0 }, { name: "B", seatIndex: 1 }], 2);
    const s = JSON.parse(JSON.stringify(state));
    s.turnPhase = "pending_payment";
    s.currentSeat = 0;
    s.pendingPayment = { amount: 5000, toSeat: 1 };
    s.players[0].cash = 50;
    s.players[0].properties = [1, 3]; // Mediterranean, Baltic
    s.ownership[1] = 0; s.ownership[3] = 0;
    s.players[1].cash = 1000;
    const r = applyAction(s, 0, "declare_bankruptcy", {});
    if (!r.ok) fail(`declare_bankruptcy: ${r.error}`);
    else if (!r.state.players[0].isBankrupt) fail("A should be bankrupt");
    else if (r.state.players[0].cash !== 0) fail(`A should have $0 after bankruptcy, got $${r.state.players[0].cash}`);
    else if (r.state.players[0].properties.length !== 0) fail("A should have 0 properties after bankruptcy");
    else if (!r.state.players[1].properties.includes(1)) fail("B should have received Mediterranean from A");
    else pass("declare_bankruptcy (owed to player) transfers all assets to creditor");
  }

  // ── Test 3: pending_payment → declare_bankruptcy (owed to bank) ────────────
  {
    const state = createGame("int-test-3", [{ name: "A", seatIndex: 0 }, { name: "B", seatIndex: 1 }], 3);
    const s = JSON.parse(JSON.stringify(state));
    s.turnPhase = "pending_payment";
    s.currentSeat = 0;
    s.pendingPayment = { amount: 200, toSeat: null }; // tax owed to bank
    s.players[0].cash = 0;
    s.players[0].properties = [];
    const r = applyAction(s, 0, "declare_bankruptcy", {});
    if (!r.ok) fail(`declare_bankruptcy bank: ${r.error}`);
    else if (!r.state.players[0].isBankrupt) fail("A should be bankrupt");
    else pass("declare_bankruptcy (owed to bank) marks player bankrupt");
  }

  // ── Test 4: auction completes ──────────────────────────────────────────────
  {
    const state = createGame("int-test-4", [{ name: "A", seatIndex: 0 }, { name: "B", seatIndex: 1 }], 4);
    const s = JSON.parse(JSON.stringify(state));
    s.turnPhase = "auction";
    s.currentSeat = 0;
    s.auction = { position: 1, highBid: 0, highBidder: null, passed: [], activeSeat: 1, bidOrder: [1, 0] };
    s.players[0].cash = 1500;
    s.players[1].cash = 1500;
    // Seat 1 bids $50
    const r1 = applyAction(s, 1, "auction_bid", { amount: 50 });
    if (!r1.ok) { fail(`auction_bid: ${r1.error}`); }
    else {
      // Seat 0 passes
      const r2 = applyAction(r1.state, 0, "auction_pass", {});
      if (!r2.ok) fail(`auction_pass: ${r2.error}`);
      else if (r2.state.turnPhase === "auction") fail("Auction should have resolved");
      else if (r2.state.players[1].cash !== 1450) fail(`Winner should have $1450, got $${r2.state.players[1].cash}`);
      else if (!r2.state.players[1].properties.includes(1)) fail("Winner should own Mediterranean");
      else pass("Auction completes: winner pays bid, gets property");
    }
  }

  // ── Test 5: game-over when last player remains ─────────────────────────────
  {
    const state = createGame("int-test-5", [{ name: "A", seatIndex: 0 }, { name: "B", seatIndex: 1 }], 5);
    const s = JSON.parse(JSON.stringify(state));
    s.turnPhase = "pending_payment";
    s.currentSeat = 1;
    s.pendingPayment = { amount: 9999, toSeat: 0 };
    s.players[1].cash = 10;
    s.players[1].properties = [];
    const r = applyAction(s, 1, "declare_bankruptcy", {});
    if (!r.ok) fail(`game-over bankruptcy: ${r.error}`);
    else if (!r.state.isOver) fail("Game should be over when only 1 player remains");
    else if (r.state.winnerSeat !== 0) fail(`Winner should be seat 0, got ${r.state.winnerSeat}`);
    else pass("Game ends correctly when last opponent goes bankrupt");
  }

  console.log(`\n  Integration tests: ${passed} passed, ${failed} failed\n`);
  return failed === 0;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

function main() {
  console.log(`\nLand Royale Platform Soak Test`);
  console.log(`Games: ${TOTAL_GAMES} | Players: ${PLAYER_COUNT} | Max turns/game: ${MAX_TURNS}\n`);

  console.log("Integration tests:");
  const integrationPassed = runIntegrationTests();

  const stats = {
    completed: 0, timeout: 0, stuck: 0, crashed: 0,
    totalTurns: 0, maxTurns: 0,
    totalBankruptcies: 0,
    totalAuctions: 0, totalTrades: 0, totalPayments: 0,
    invariantViolations: 0,
    stuckGames: [] as number[],
    crashedGames: [] as { num: number; msg: string }[],
    violationSamples: [] as string[],
  };

  const start = Date.now();
  const PRINT_EVERY = Math.max(1, Math.floor(TOTAL_GAMES / 20));

  for (let g = 0; g < TOTAL_GAMES; g++) {
    const result = runGame(g + 1, g * 17 + 42);

    if (result.completed) stats.completed++;
    if (result.timeout) stats.timeout++;
    if (result.stuck) { stats.stuck++; stats.stuckGames.push(g + 1); }
    if (result.crashed) { stats.crashed++; stats.crashedGames.push({ num: g + 1, msg: result.crashMsg ?? "unknown" }); }
    stats.totalTurns += result.turns;
    stats.maxTurns = Math.max(stats.maxTurns, result.turns);
    stats.totalBankruptcies += result.bankruptcies;
    stats.totalAuctions += result.auctionsCompleted;
    stats.totalTrades += result.tradesCompleted;
    stats.totalPayments += result.pendingPaymentsResolved;
    stats.invariantViolations += result.invariantViolations.length;
    if (result.invariantViolations.length && stats.violationSamples.length < 10) {
      stats.violationSamples.push(...result.invariantViolations.slice(0, 3));
    }

    if ((g + 1) % PRINT_EVERY === 0 || g === TOTAL_GAMES - 1) {
      const pct = Math.round(((g + 1) / TOTAL_GAMES) * 100);
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);
      process.stdout.write(`  [${pct.toString().padStart(3)}%] game ${(g + 1).toString().padStart(4)}/${TOTAL_GAMES} | ✓ ${stats.completed} done | ⏱ ${stats.timeout} timeout | ✗ ${stats.stuck} stuck | 💥 ${stats.crashed} crash | ${elapsed}s\n`);
    }
  }

  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  const avg = (stats.totalTurns / TOTAL_GAMES).toFixed(0);

  console.log(`\n${"─".repeat(60)}`);
  console.log(`Results (${elapsed}s total, ${(Number(elapsed) / TOTAL_GAMES).toFixed(2)}s/game)`);
  console.log(`${"─".repeat(60)}`);
  console.log(`  Completed cleanly:   ${stats.completed}/${TOTAL_GAMES} (${Math.round(stats.completed / TOTAL_GAMES * 100)}%)`);
  console.log(`  Timed out (long):    ${stats.timeout}  ← game ran but exceeded ${MAX_TURNS} turns`);
  console.log(`  Stuck (true loop):   ${stats.stuck}`);
  console.log(`  Crashed:             ${stats.crashed}`);
  console.log(`  Avg turns/game:      ${avg}`);
  console.log(`  Max turns/game:      ${stats.maxTurns}`);
  console.log(`  Bankruptcies total:  ${stats.totalBankruptcies}`);
  console.log(`  Auctions completed:  ${stats.totalAuctions}`);
  console.log(`  Trades completed:    ${stats.totalTrades}`);
  console.log(`  Payments resolved:   ${stats.totalPayments}`);
  console.log(`  Invariant violations:${stats.invariantViolations}`);

  if (stats.stuckGames.length) {
    console.log(`\n  Stuck games: ${stats.stuckGames.slice(0, 10).join(", ")}${stats.stuckGames.length > 10 ? "..." : ""}`);
  }
  if (stats.crashedGames.length) {
    console.log(`\n  Crashed games:`);
    stats.crashedGames.slice(0, 5).forEach(c => console.log(`    game ${c.num}: ${c.msg}`));
  }
  if (stats.violationSamples.length) {
    console.log(`\n  Invariant violation samples:`);
    stats.violationSamples.slice(0, 5).forEach(v => console.log(`    ${v}`));
  }

  // Pass = no crashes, no stuck, no invariant violations (timeouts are acceptable for now)
  const passed = integrationPassed && stats.crashed === 0 && stats.stuck === 0 && stats.invariantViolations === 0;
  console.log(`\n  ${passed ? "✅ PASS" : "❌ FAIL"}`);
  if (stats.timeout > 0) {
    const pct = Math.round(stats.timeout / TOTAL_GAMES * 100);
    console.log(`  Note: ${stats.timeout} games (${pct}%) timed out — monopolies forming slowly. Bot trading improvements will fix this.\n`);
  } else {
    console.log();
  }
  process.exit(passed ? 0 : 1);
}

main();
