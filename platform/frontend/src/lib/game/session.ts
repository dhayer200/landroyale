import type { WebSocket } from "ws";
import type { GameState, GameEvent } from "./types";
import { createGame, applyAction, getAvailableActions, evaluateTradeForBot } from "./engine";
import { chooseBotAction, findBotTradeOffer } from "./bot";
import { BOARD } from "./board";

export interface PlayerInfo {
  seatIndex: number;
  name: string;
  isBot: boolean;
}

const AFK_TIMEOUT_CONNECTED = 300_000; // 5 min if tab is open
const AFK_TIMEOUT_DISCONNECTED = 60_000; // 1 min if tab is closed
const AFK_RESIGN_AFTER = 3;             // auto-resign after 3 consecutive AFK turns

export class GameSession {
  gameId: string;
  state: GameState;
  botSeats: Set<number>;
  private clients: Map<number, WebSocket> = new Map();
  private seq = 0;
  private afkTimer: ReturnType<typeof setTimeout> | null = null;
  private afkStreak: Map<number, number> = new Map();
  private botAggression = 1.0;
  private aiTakeoverSeats: Set<number> = new Set(); // human seats where AI is playing

  constructor(gameId: string, players: PlayerInfo[], seed?: number) {
    this.gameId = gameId;
    this.botSeats = new Set(players.filter(p => p.isBot).map(p => p.seatIndex));
    this.state = createGame(
      gameId,
      players.map(p => ({ name: p.name, seatIndex: p.seatIndex })),
      seed,
    );
  }

  connect(seatIndex: number, ws: WebSocket) {
    this.clients.set(seatIndex, ws);

    ws.on("message", (data: Buffer) => {
      try {
        const msg = JSON.parse(data.toString()) as { action: string } & Record<string, unknown>;
        const { action, ...params } = msg;
        this.handleAction(seatIndex, action, params);
      } catch {
        this.sendError(seatIndex, "Invalid message");
      }
    });

    ws.on("close", () => {
      this.clients.delete(seatIndex);
    });

    // Send full state snapshot on connect
    this.sendTo(seatIndex, {
      type: "snapshot",
      seq: this.seq,
      seatIndex: null,
      log: [],
      availableActions: getAvailableActions(this.state, seatIndex),
      state: this.state,
    });

    // If it's a bot's turn right after connect, kick off bot turns
    this.maybeBotTurn();
    this.resetAfkTimer();
  }

  handleAction(seatIndex: number, action: string, params: Record<string, unknown>) {
    // AI takeover toggle
    if (action === "set_ai_takeover") {
      const enabled = params.enabled as boolean;
      if (enabled) this.aiTakeoverSeats.add(seatIndex);
      else this.aiTakeoverSeats.delete(seatIndex);
      setTimeout(() => this.maybeBotTurn(), 300);
      return;
    }

    // Resign
    if (action === "resign") {
      this.handleResign(seatIndex, "resigned");
      return;
    }

    // Chat is handled at session level — not a game action
    if (action === "chat") {
      const player = this.state.players[seatIndex];
      const msg = String(params.message ?? "").trim().slice(0, 200);
      if (!msg || !player) return;
      const chatEvent: GameEvent = {
        type: "chat",
        seq: ++this.seq,
        seatIndex,
        log: [`💬 ${player.name}: ${msg}`],
        availableActions: [],
      };
      for (const [seat, ws] of this.clients) {
        if (ws.readyState !== 1) continue;
        ws.send(JSON.stringify({ ...chatEvent, state: this.state, availableActions: getAvailableActions(this.state, seat) }));
      }
      return;
    }

    const result = applyAction(this.state, seatIndex, action, params);
    if (!result.ok) {
      this.sendError(seatIndex, result.error ?? "Action failed");
      return;
    }

    this.afkStreak.set(seatIndex, 0); // reset AFK streak on any successful action
    this.state = result.state;
    this.broadcastEvents(result.events);
    this.resetAfkTimer();

    // Check for game over
    if (this.state.isOver) {
      this.broadcastEvents([{
        type: "game_end",
        seq: 0,
        seatIndex: null,
        log: [`Game over! ${this.state.players[this.state.winnerSeat!]?.name} wins!`],
        availableActions: [],
        winnerSeat: this.state.winnerSeat,
      }]);
      this.finalizeGame();
      return;
    }

    // If a trade was just created, set up auto-expire and bot response
    if (action === "trade_create") {
      const trade = this.state.pendingTrades.find(t => t.status === "pending" && t.fromSeat === seatIndex);
      if (trade) {
        if (this.botSeats.has(trade.toSeat)) {
          setTimeout(() => this.botRespondToTrade(trade.id, trade.toSeat), 1500);
        } else {
          // Auto-expire human trades after 60 seconds
          setTimeout(() => this.expireTrade(trade.id), 60_000);
        }
      }
    }

    // Kick off bot turns after human action settles
    setTimeout(() => this.maybeBotTurn(), 300);
  }

  private maybeBotTurn() {
    if (this.state.isOver) return;

    // Auction phase: the activeSeat bot needs to bid or pass, regardless of currentSeat
    if (this.state.turnPhase === "auction" && this.state.auction) {
      const activeSeat = this.state.auction.activeSeat;
      if (this.botSeats.has(activeSeat) || this.aiTakeoverSeats.has(activeSeat)) {
        setTimeout(() => this.botAuctionAction(activeSeat), 180);
      }
      return;
    }

    // Pending payment: if the debtor is a bot, have it declare bankruptcy immediately
    // (bots have no assets to sell in this simplified flow — they'd need cash to pay)
    if (this.state.turnPhase === "pending_payment") {
      const debtor = this.state.currentSeat;
      if (this.botSeats.has(debtor)) {
        setTimeout(() => {
          const result = applyAction(this.state, debtor, "declare_bankruptcy", {});
          if (result.ok) { this.state = result.state; this.broadcastEvents(result.events); this.maybeBotTurn(); }
        }, 800);
      }
      return;
    }

    const currentSeat = this.state.currentSeat;
    const isAiTakeover = this.aiTakeoverSeats.has(currentSeat);
    if (!this.botSeats.has(currentSeat) && !isAiTakeover) return;

    const player = this.state.players[currentSeat];
    if (!player || player.isBankrupt) return;

    // In post_roll, check if bot wants to propose a trade before ending turn
    if (this.state.turnPhase === "post_roll" && Math.random() < 0.7) {
      const proposal = findBotTradeOffer(this.state, currentSeat);
      if (proposal) {
        const tradeResult = applyAction(this.state, currentSeat, "trade_create", proposal as unknown as Record<string, unknown>);
        if (tradeResult.ok) {
          this.state = tradeResult.state;
          this.broadcastEvents(tradeResult.events);
          // If recipient is another bot, auto-respond after delay
          const newTrade = this.state.pendingTrades.find(t => t.fromSeat === currentSeat && t.status === "pending");
          if (newTrade && this.botSeats.has(newTrade.toSeat)) {
            setTimeout(() => this.botRespondToTrade(newTrade.id, newTrade.toSeat), 1200);
          }
          // Continue bot turn after trade
          setTimeout(() => this.maybeBotTurn(), 500);
          return;
        }
      }
    }

    const action = chooseBotAction(this.state, currentSeat, this.botAggression);
    if (!action) return;

    const result = applyAction(this.state, currentSeat, action.action, action.params);
    if (!result.ok) return;

    this.state = result.state;
    this.broadcastEvents(result.events);

    if (this.state.isOver) {
      this.broadcastEvents([{
        type: "game_end",
        seq: 0,
        seatIndex: null,
        log: [`Game over! ${this.state.players[this.state.winnerSeat!]?.name} wins!`],
        availableActions: [],
        winnerSeat: this.state.winnerSeat,
      }]);
      this.finalizeGame();
      return;
    }

    // Continue bot chain with delay for readable game log
    const delay = action.action === "end_turn" ? 400 : 150;
    setTimeout(() => { this.maybeBotTurn(); this.resetAfkTimer(); }, delay);
  }

  private botAuctionAction(botSeat: number) {
    if (!this.state.auction || this.state.turnPhase !== "auction") return;
    if (this.state.auction.activeSeat !== botSeat) return;

    const auction = this.state.auction;
    const sq = BOARD[auction.position];
    const bot = this.state.players[botSeat];
    if (!bot) return;

    // Aggressive bidding: bid up to 110% of list price (properties are worth owning)
    // Bots also factor in how many of the color group they already own
    const price = sq.price ?? 0;
    const ownedInGroup = this.state.players[botSeat]?.properties.filter(p => {
      const { BOARD: B } = require("./board");
      return B[p]?.color && B[p].color === sq.color;
    }).length ?? 0;
    // Raise ceiling if they own part of the set (completing monopoly is worth more)
    const setBonus = ownedInGroup > 0 ? 1.3 : 1.1;
    const ceiling = Math.floor(price * setBonus);
    const minBid = auction.highBid + 1;
    const shouldBid = minBid <= ceiling && bot.cash >= minBid;

    // Bid strategically: jump ahead by a meaningful amount rather than $1 at a time
    // Bid between minBid and 40% of the way to ceiling (creates competitive pressure)
    let bidAmount = minBid;
    if (shouldBid && ceiling > minBid) {
      const jumpRange = Math.floor((ceiling - minBid) * 0.4);
      if (jumpRange > 1) bidAmount = minBid + Math.floor(Math.random() * jumpRange);
      bidAmount = Math.min(bidAmount, Math.min(ceiling, bot.cash));
    }

    const action = shouldBid ? "auction_bid" : "auction_pass";
    const params = shouldBid ? { amount: bidAmount } : {};
    const result = applyAction(this.state, botSeat, action, params);
    if (!result.ok) return;

    this.state = result.state;
    this.broadcastEvents(result.events);

    setTimeout(() => this.maybeBotTurn(), 180);
  }

  private expireTrade(tradeId: string) {
    const trade = this.state.pendingTrades.find(t => t.id === tradeId && t.status === "pending");
    if (!trade) return;
    const result = applyAction(this.state, trade.fromSeat, "trade_cancel", { tradeId });
    if (!result.ok) return;
    this.state = result.state;
    if (result.events[0]) result.events[0].log.push("Trade expired (60 second timeout)");
    this.broadcastEvents(result.events);
  }

  private botRespondToTrade(tradeId: string, botSeat: number) {
    const trade = this.state.pendingTrades.find(t => t.id === tradeId && t.status === "pending");
    if (!trade) return;

    const { decision, reason } = evaluateTradeForBot(this.state, botSeat, trade);
    const result = applyAction(this.state, botSeat, decision === "accept" ? "trade_accept" : "trade_reject", { tradeId });
    if (!result.ok) return;

    this.state = result.state;
    // Attach bot reason to the event log
    if (result.events[0]) result.events[0].log.push(reason);
    this.broadcastEvents(result.events);
  }

  private resetAfkTimer() {
    if (this.afkTimer) clearTimeout(this.afkTimer);
    if (this.state.isOver) return;

    const currentSeat = this.state.currentSeat;
    if (this.botSeats.has(currentSeat)) return;
    if (this.state.players[currentSeat]?.isBankrupt) return;

    const timeout = this.clients.has(currentSeat) ? AFK_TIMEOUT_CONNECTED : AFK_TIMEOUT_DISCONNECTED;
    this.afkTimer = setTimeout(() => this.triggerAfkAction(currentSeat), timeout);
  }

  private triggerAfkAction(seatIndex: number) {
    if (this.state.isOver) return;
    if (this.state.players[seatIndex]?.isBankrupt) return;

    const streak = (this.afkStreak.get(seatIndex) ?? 0) + 1;
    this.afkStreak.set(seatIndex, streak);

    if (streak >= AFK_RESIGN_AFTER) {
      this.handleResign(seatIndex, "abandoned");
      return;
    }

    const actions = getAvailableActions(this.state, seatIndex).map(a => a.id);
    const auto = this.pickAfkAction(actions);
    if (!auto) return;

    const result = applyAction(this.state, seatIndex, auto.action, auto.params ?? {});
    if (!result.ok) return;

    this.state = result.state;
    const playerName = this.state.players[seatIndex]?.name ?? "Player";
    if (result.events[0]) result.events[0].log.unshift(`⏱ ${playerName} was AFK — auto-played`);
    this.broadcastEvents(result.events);
    setTimeout(() => this.maybeBotTurn(), 300);
    this.resetAfkTimer();
  }

  private pickAfkAction(actions: string[]): { action: string; params?: Record<string, unknown> } | null {
    if (actions.includes("roll_dice"))        return { action: "roll_dice" };
    if (actions.includes("end_turn"))         return { action: "end_turn" };
    if (actions.includes("decline_property")) return { action: "decline_property" };
    if (actions.includes("pay_jail"))         return { action: "pay_jail" };
    if (actions.includes("auction_pass"))     return { action: "auction_pass" };
    if (actions.includes("declare_bankruptcy")) return { action: "declare_bankruptcy" };
    return null;
  }

  private handleResign(seatIndex: number, reason: "resigned" | "abandoned") {
    const player = this.state.players[seatIndex];
    if (!player || player.isBankrupt) return;

    if (this.afkTimer) { clearTimeout(this.afkTimer); this.afkTimer = null; }

    const result = applyAction(this.state, seatIndex, "declare_bankruptcy", {});
    if (!result.ok) return;

    this.state = result.state;
    const label = reason === "resigned" ? "resigned" : "was removed for being AFK";
    if (result.events[0]) result.events[0].log.unshift(`🏳 ${player.name} ${label}`);
    this.broadcastEvents(result.events);

    if (this.state.isOver) {
      this.broadcastEvents([{
        type: "game_end",
        seq: 0,
        seatIndex: null,
        log: [`Game over! ${this.state.players[this.state.winnerSeat!]?.name} wins!`],
        availableActions: [],
        winnerSeat: this.state.winnerSeat,
      }]);
      this.finalizeGame();
      return;
    }

    setTimeout(() => this.maybeBotTurn(), 300);
    this.resetAfkTimer();
  }

  private broadcastEvents(events: GameEvent[]) {
    const toWrite: GameEvent[] = [];
    for (const event of events) {
      if (event.type === "_log") continue;
      event.seq = ++this.seq;
      toWrite.push(event);

      for (const [seat, ws] of this.clients) {
        if (ws.readyState !== 1) continue;
        const payload: GameEvent = {
          ...event,
          state: this.state,          // always send authoritative state
          availableActions: getAvailableActions(this.state, seat),
        };
        ws.send(JSON.stringify(payload));
      }
    }
    if (toWrite.length > 0) this.persistBatch(toWrite);
  }

  private finalizeGame() {
    (async () => {
      try {
        const { default: pool } = await import("../db");
        const { updateFFARatings, DEFAULT_RATING } = await import("../glicko");

        const all = this.state.players;

        // Rank players: winner first, then by net worth, bankrupt players last
        const ranked = [...all].sort((a, b) => {
          if (a.seatIndex === this.state.winnerSeat) return -1;
          if (b.seatIndex === this.state.winnerSeat) return 1;
          if (a.isBankrupt && !b.isBankrupt) return 1;
          if (!a.isBankrupt && b.isBankrupt) return -1;
          return 0;
        });

        // Mark game complete + update player final stats
        await pool.query(
          "UPDATE games SET status = 'completed', ended_at = NOW(), turn_number = $1 WHERE id = $2",
          [this.state.turnNumber, this.gameId],
        );
        for (const p of all) {
          const netWorth = p.cash + p.properties.reduce((sum, pos) => {
            const { BOARD } = require("./board");
            const sq = BOARD[pos];
            return sum + (p.mortgaged.includes(pos) ? (sq.mortgageValue ?? 0) : (sq.price ?? 0));
          }, 0);
          await pool.query(
            "UPDATE game_players SET is_bankrupt = $1, final_net_worth = $2 WHERE game_id = $3 AND seat_index = $4",
            [p.isBankrupt, netWorth, this.gameId, p.seatIndex],
          );
        }

        // Only update ratings for human vs human games (skip pure bot games)
        const humanCount = all.filter(p => !this.botSeats.has(p.seatIndex)).length;
        const isAllBots = humanCount <= 1; // solo vs bots doesn't count for ratings

        const rows = isAllBots ? { rows: [] } : await pool.query(
          `SELECT gp.seat_index, gp.user_id, r.rating, r.rd, r.volatility, r.games_played, r.wins
           FROM game_players gp
           LEFT JOIN ratings r ON r.user_id = gp.user_id AND r.mode = 'ffa'
           WHERE gp.game_id = $1 AND gp.is_bot = false AND gp.user_id IS NOT NULL`,
          [this.gameId],
        );

        if (!isAllBots && rows.rows.length >= 2) {
          const players = rows.rows.map((r: Record<string, unknown>) => ({
            seatIndex: r.seat_index as number,
            userId: r.user_id as string,
            current: {
              rating: (r.rating as number) ?? DEFAULT_RATING.rating,
              rd: (r.rd as number) ?? DEFAULT_RATING.rd,
              volatility: (r.volatility as number) ?? DEFAULT_RATING.volatility,
            },
            gamesPlayed: (r.games_played as number) ?? 0,
            wins: (r.wins as number) ?? 0,
          }));

          const placements = players.map(p => ranked.findIndex(r => r.seatIndex === p.seatIndex));
          const updated = updateFFARatings(players.map(p => p.current), placements);

          for (let i = 0; i < players.length; i++) {
            const p = players[i];
            const u = updated[i];
            const isWinner = p.seatIndex === this.state.winnerSeat;
            await pool.query(
              `INSERT INTO ratings (id, user_id, mode, rating, rd, volatility, games_played, wins, updated_at)
               VALUES (gen_random_uuid(), $1, 'ffa', $2, $3, $4, $5, $6, NOW())
               ON CONFLICT (user_id, mode) DO UPDATE
               SET rating = $2, rd = $3, volatility = $4, games_played = $5, wins = $6, updated_at = NOW()`,
              [p.userId, u.rating, u.rd, u.volatility, p.gamesPlayed + 1, p.wins + (isWinner ? 1 : 0)],
            );
          }
        }
        // Pseudo-learning: adjust bot aggression based on outcome
        // Bot wins → more aggressive next time, bot loses early → more cautious
        const botSeatsArr = Array.from(this.botSeats);
        if (botSeatsArr.length > 0) {
          const botWon = botSeatsArr.some(s => s === this.state.winnerSeat);
          const botBankruptEarly = botSeatsArr.some(s => {
            const p = this.state.players[s];
            return p?.isBankrupt && this.state.turnNumber < 30;
          });
          const delta = botWon ? 0.03 : botBankruptEarly ? -0.04 : -0.01;
          const stratRow = await pool.query("SELECT value, sample_size FROM bot_strategy WHERE key = 'aggression'");
          const current = (stratRow.rows[0]?.value as number) ?? 1.0;
          const samples = (stratRow.rows[0]?.sample_size as number) ?? 0;
          const next = Math.min(1.5, Math.max(0.5, current + delta));
          await pool.query(
            "INSERT INTO bot_strategy (key, value, sample_size, updated_at) VALUES ('aggression', $1, $2, NOW()) ON CONFLICT (key) DO UPDATE SET value = $1, sample_size = $2, updated_at = NOW()",
            [next, samples + 1],
          );
          console.log(`[BotLearn] aggression ${current.toFixed(3)} → ${next.toFixed(3)} (${botWon ? "won" : botBankruptEarly ? "early bankrupt" : "lost"}, n=${samples + 1})`);
        }
      } catch (e) {
        console.error(`[Finalize] Failed to finalize game ${this.gameId}:`, e);
      }
    })();
  }

  private persistBatch(events: GameEvent[]) {
    // Fire-and-forget — never blocks the game loop
    (async () => {
      try {
        const { default: pool } = await import("../db");
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          for (const ev of events) {
            await client.query(
              `INSERT INTO game_events (id, game_id, sequence_number, player_id, event_type, payload, created_at)
               VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, NOW())`,
              [this.gameId, ev.seq, ev.seatIndex ?? null, ev.type, JSON.stringify(ev)],
            );
          }
          await client.query("COMMIT");
        } catch (e) {
          await client.query("ROLLBACK");
          throw e;
        } finally {
          client.release();
        }
        // Upsert snapshot outside transaction — best-effort, state can be re-derived from events
        await pool.query(
          `INSERT INTO game_state_snapshots (id, game_id, turn_number, state_json, updated_at)
           VALUES (gen_random_uuid(), $1, $2, $3, NOW())
           ON CONFLICT (game_id) DO UPDATE SET turn_number = $2, state_json = $3, updated_at = NOW()`,
          [this.gameId, this.state.turnNumber, JSON.stringify(this.state)],
        );
      } catch (e) {
        console.error(`[Persist] Failed to write events for game ${this.gameId}:`, e);
      }
    })();
  }

  private sendTo(seatIndex: number, event: GameEvent) {
    const ws = this.clients.get(seatIndex);
    if (ws?.readyState === 1) {
      ws.send(JSON.stringify(event));
    }
  }

  private sendError(seatIndex: number, message: string) {
    const ws = this.clients.get(seatIndex);
    if (ws?.readyState === 1) {
      ws.send(JSON.stringify({ type: "error", message, seq: this.seq, seatIndex: null, log: [], availableActions: [] }));
    }
  }
}

// Store sessions on globalThis so they're shared across Next.js module instances
declare global {
  // eslint-disable-next-line no-var
  var __landroyale_sessions: Map<string, GameSession> | undefined;
}

if (!global.__landroyale_sessions) {
  global.__landroyale_sessions = new Map<string, GameSession>();
}
export const sessions: Map<string, GameSession> = global.__landroyale_sessions;

export async function restoreSessionFromDB(gameId: string): Promise<GameSession | null> {
  try {
    // Dynamic import avoids circular deps with Next.js module system
    const { query, queryOne } = await import("../db");

    const game = await queryOne<{ status: string }>(
      "SELECT status FROM games WHERE id = $1", [gameId],
    );
    if (!game || game.status !== "active") return null;

    const players = await query<{ seat_index: number; display_name: string; is_bot: boolean }>(
      "SELECT seat_index, display_name, is_bot FROM game_players WHERE game_id = $1 ORDER BY seat_index",
      [gameId],
    );
    if (!players.length) return null;

    const snap = await queryOne<{ state_json: unknown }>(
      "SELECT state_json FROM game_state_snapshots WHERE game_id = $1", [gameId],
    );
    if (!snap) return null;

    const session = new GameSession(gameId, players.map(p => ({
      seatIndex: p.seat_index,
      name: p.display_name,
      isBot: p.is_bot,
    })));
    session.state = snap.state_json as import("./types").GameState;

    // Restore seq counter so we never re-use sequence numbers after restart
    const seqRow = await queryOne<{ max_seq: number | null }>(
      "SELECT MAX(sequence_number) as max_seq FROM game_events WHERE game_id = $1", [gameId],
    );
    if (seqRow?.max_seq != null) session["seq"] = seqRow.max_seq;

    // Load learned aggression
    const agRow = await queryOne<{ value: number }>("SELECT value FROM bot_strategy WHERE key = 'aggression'");
    if (agRow) session["botAggression"] = Math.min(1.5, Math.max(0.5, agRow.value));

    sessions.set(gameId, session);
    console.log(`[Session] Restored game ${gameId} from DB snapshot (seq=${session["seq"]})`);
    return session;
  } catch (e) {
    console.error("[Session] Failed to restore from DB:", e);
    return null;
  }
}

export function getOrCreateSession(
  gameId: string,
  players: PlayerInfo[],
  seed?: number,
): GameSession {
  if (!sessions.has(gameId)) {
    sessions.set(gameId, new GameSession(gameId, players, seed));
  }
  return sessions.get(gameId)!;
}

export function getSession(gameId: string): GameSession | undefined {
  return sessions.get(gameId);
}
