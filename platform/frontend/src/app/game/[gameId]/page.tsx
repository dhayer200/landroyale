"use client";

import { useEffect, useReducer, useCallback, useState, useRef } from "react";
import { useParams } from "next/navigation";
import { useGameSocket } from "@/lib/useGameSocket";
import GameBoard from "@/components/GameBoard";
import FloatingWindow from "@/components/FloatingWindow";
import SquareInfoBody from "@/components/SquareInfoBody";
import TurnClock from "@/components/TurnClock";
import Link from "next/link";
import { teamLabel } from "@/lib/teams";
import type { AvailableAction, GameEvent as LibGameEvent, TradeOffer, TradeAsset } from "@/lib/game/types";
import { BOARD } from "@/lib/game/board";
import { getTradeableProperties, tradeImpactText } from "@/lib/game/engine";
import { PLAYER_COLORS } from "@/lib/playerColors";
import { PIECE_KEY, buildPieceMap, MONOPOLY_PIECES } from "@/lib/pieces";

const SEAT_KEY = "lr_seat";
const INVITE_KEY = "lr_invite";

// ─── Types (frontend view of server state) ────────────────────────────────────

interface PlayerState {
  seatIndex: number;
  name: string;
  cash: number;
  position: number;
  inJail: boolean;
  jailTurns: number;
  properties: number[];
  houses: Record<number, number>;
  mortgaged: number[];
  purchasePrices?: Record<number, number>;
  isBankrupt: boolean;
  goojfCards: number;
}

interface AuctionState {
  position: number;
  highBid: number;
  highBidder: number | null;
  passed: number[];
  activeSeat: number;
  bidOrder: number[];
}

interface GameState {
  gameId: string;
  turnNumber: number;
  currentSeat: number;
  turnPhase: string;
  players: PlayerState[];
  ownership: Record<number, number>;
  housesInBank: number;
  hotelsInBank: number;
  lastRoll: [number, number] | null;
  isOver: boolean;
  winnerSeat: number | null;
  pendingTrades?: TradeOffer[];
  auction?: AuctionState;
  pendingPayment?: { amount: number; toSeat: number | null };
  format?: "ffa" | "1v1" | "2v2";
  teamBySeat?: Record<number, number>;
  chanceIndex?: number;
  communityChestIndex?: number;
  freeParkingPool?: number;
  rules?: import("@/lib/rulePresets").GameRules;
}

interface SessionMeta {
  timerMode?: string;
  isPractice?: boolean;
  isPrivate?: boolean;
  turnClock?: { deadlineAt: number | null; activeSeat: number; timerMode?: string };
  playerRatings?: Record<number, number>;
}

type GameEvent = LibGameEvent & { state?: GameState };

// ─── Reducer ──────────────────────────────────────────────────────────────────

function gameReducer(state: GameState | null, event: GameEvent): GameState | null {
  // Server always sends authoritative full state — use it directly.
  // This eliminates all client/server state divergence (card effects, rent, etc.)
  if (event.state) return event.state as GameState;
  return state;
}

// ─── Square names for UI ──────────────────────────────────────────────────────

// Use board shortNames directly so renaming board.ts is the only change needed
import { BOARD as _BOARD_REF } from "@/lib/game/board";
const SQUARE_NAMES: Record<number, string> = Object.fromEntries(
  _BOARD_REF.map(sq => [sq.position, sq.shortName])
);

// ─── Ledger (accounting-style game log) ──────────────────────────────────────

interface LedgerEntry { desc: string; debit?: number; credit?: number }
interface LedgerDay { turn: number; playerName: string; d1: number; d2: number; entries: LedgerEntry[] }

function parseLedgerEntry(text: string): LedgerEntry | null {
  if (!text || text.startsWith("💬")) return null;

  // Only money-moving events belong in the ledger — filter everything else up front
  if (/ bids \$| passed on | passed for /i.test(text)) return null;
  if (/auction bid|auction pass|auction starts|No bids for/i.test(text)) return null;
  if (/ended their turn|mortgaged, no rent|landed on own property/i.test(text)) return null;
  if (/moved to |landed on |drew (Chance|Community Chest)|rolled \d/i.test(text)) return null;
  if (/Go To Jail|to Jail|sent to Jail|used Get Out of Jail/i.test(text)) return null;
  if (/trade (offer|accepted|rejected|cancelled)/i.test(text)) return null;
  if (/bankrupt/i.test(text)) return null;

  let m: RegExpMatchArray | null;

  if ((m = text.match(/(?:passed|landed on) Go[^$]*\$(\d+)/))) return { desc: "Passed Go", credit: +m[1] };
  if ((m = text.match(/paid \$(\d+) rent to .+? for (.+)/)))    return { desc: `Rent · ${m[2]}`, debit: +m[1] };
  if ((m = text.match(/owes \$(\d+) rent to .+? for (.+?) —/))) return { desc: `Owes rent · ${m[2]}`, debit: +m[1] };
  if ((m = text.match(/bought (.+?) for \$(\d+)/)))              return { desc: `Buy · ${m[1]}`, debit: +m[2] };
  if ((m = text.match(/won the auction for (.+?) — paid \$(\d+)/))) return { desc: `Auction · ${m[1]}`, debit: +m[2] };
  if ((m = text.match(/paid \$(\d+) tax/)))                      return { desc: "Tax", debit: +m[1] };
  if (/paid \$50 bail/.test(text))                               return { desc: "Jail bail", debit: 50 };
  if ((m = text.match(/built a (house|hotel) on (.+?) — paid \$(\d+)/)))
    return { desc: `Build ${m[1] === "hotel" ? "🏨" : "🏠"} · ${m[2]}`, debit: +m[3] };
  if ((m = text.match(/sold a (house|hotel) on (.+?) — received \$(\d+)/)))
    return { desc: `Sell ${m[1] === "hotel" ? "🏨" : "🏠"} · ${m[2]}`, credit: +m[3] };
  if ((m = text.match(/mortgaged (.+?) — received \$(\d+)/)))    return { desc: `Mortgage · ${m[1]}`, credit: +m[2] };
  if ((m = text.match(/unmortgaged (.+?) — paid \$(\d+)/)))      return { desc: `Unmortgage · ${m[1]}`, debit: +m[2] };

  // Card effects with amounts only
  const cardDesc = text.replace(/^.+?(?:Chance|Community Chest): "|^.+?: /, '').replace(/"$/, '').slice(0, 40);
  if ((m = text.match(/collected \$(\d+)/)))  return { desc: cardDesc || "Card income",  credit: +m[1] };
  if ((m = text.match(/paid \$(\d+)/)))       return { desc: cardDesc || "Card expense", debit: +m[1] };
  if ((m = text.match(/received \$(\d+)/)))   return { desc: cardDesc || "Card income",  credit: +m[1] };

  // Anything without a dollar amount is noise — skip
  return null;
}

// ─── Component ────────────────────────────────────────────────────────────────

interface LogEntry { text: string; ts: number; isChat?: boolean }

const COLOR_HEX: Record<string, string> = {
  purple: "#92400e", light_blue: "#38bdf8", pink: "#db2777",
  orange: "#f97316", red: "#dc2626", yellow: "#ca8a04",
  green: "#16a34a", dark_blue: "#1d4ed8",
};

const COLOR_DISPLAY_NAME: Record<string, string> = {
  purple: "Brown", light_blue: "Light Blue", pink: "Pink",
  orange: "Orange", red: "Red", yellow: "Yellow",
  green: "Green", dark_blue: "Dark Blue",
};


function netWorth(player: PlayerState, _ownership: Record<number, number>): number {
  let worth = player.cash;
  for (const pos of player.properties) {
    const sq = BOARD[pos];
    if (player.mortgaged.includes(pos)) {
      worth += sq.mortgageValue ?? 0;
    } else {
      worth += sq.price ?? 0;
      const houses = player.houses[pos] ?? 0;
      if (houses > 0 && sq.houseCost) {
        worth += Math.floor(houses * sq.houseCost * 0.5);
      }
    }
  }
  return worth;
}

function phaseName(phase: string): string {
  switch (phase) {
    case "pre_roll": return "Rolling dice…";
    case "post_roll": return "Managing properties / ending turn…";
    case "pending_buy": return "Deciding to buy or auction…";
    case "pending_jail": return "In jail — deciding action…";
    case "auction": return "Bidding in auction…";
    case "pending_payment": return "Raising cash to pay rent…";
    default: return phase;
  }
}


const DICE_FACE = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

export default function GamePage() {
  const { gameId } = useParams<{ gameId: string }>();
  const [gameState, dispatch] = useReducer(gameReducer, null);
  const [seatIndex, setSeatIndex] = useState(0);
  const [wsVersion, setWsVersion] = useState(0); // 0 = waiting for seat + secret before connecting
  const [availableActions, setAvailableActions] = useState<AvailableAction[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [wsError, setWsError] = useState<string | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<number | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(true);
  const [leaderboardOpen, setLeaderboardOpen] = useState(true);
  const [expandedStanding, setExpandedStanding] = useState<number | null>(null);
  const [showDangerMenu, setShowDangerMenu] = useState(false);
  const [aiTakeover, setAiTakeover] = useState(false);
  const [botSpeed, setBotSpeed] = useState<"fast" | "normal" | "slow" | "very_slow">("normal");
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [ledgerSeat, setLedgerSeat] = useState<number | null>(null);
  // Trade offers opened as floating windows (array of trade IDs)
  const [openTradeWindows, setOpenTradeWindows] = useState<string[]>([]);
  const [sessionMeta, setSessionMeta] = useState<SessionMeta | null>(null);
  const [ratingDeltas, setRatingDeltas] = useState<Record<number, { before: number; after: number }>>({});
  const [wsConnected, setWsConnected] = useState(false);

  // Replay system — store every state snapshot, allow scrubbing back/forward
  const stateHistoryRef = useRef<{ state: GameState; label: string }[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null); // null = live

  // Trade state
  const [tradeOpen, setTradeOpen] = useState(false);
  const [tradeTarget, setTradeTarget] = useState<number | null>(null);
  const [tradeOffered, setTradeOffered] = useState<TradeAsset[]>([]);
  const [tradeRequested, setTradeRequested] = useState<TradeAsset[]>([]);
  const [tradeCashOffer, setTradeCashOffer] = useState("");
  const [tradeCashRequest, setTradeCashRequest] = useState("");
  const [humanPiece, setHumanPiece] = useState(MONOPOLY_PIECES[0].emoji);
  const [auctionBidAmt, setAuctionBidAmt] = useState("");
  const logRef = useRef<HTMLDivElement>(null);
  const [ledger, setLedger] = useState<LedgerDay[]>([]);
  const ledgerAccRef = useRef<{ currentDay: LedgerDay | null; days: LedgerDay[] }>({ currentDay: null, days: [] });

  // Read seat + piece from sessionStorage, load secret, then connect WebSocket.
  useEffect(() => {
    const s = sessionStorage.getItem(SEAT_KEY);
    const seat = s ? parseInt(s, 10) : 0;
    setSeatIndex(seat);
    const p = sessionStorage.getItem(PIECE_KEY);
    if (p) setHumanPiece(p);

    const secretKey = `lr_secret_${gameId}_${seat}`;
    const connect = () => setWsVersion(v => (v <= 0 ? 1 : v + 1));

    if (localStorage.getItem(secretKey)) {
      connect();
      return;
    }

    const invite = sessionStorage.getItem(INVITE_KEY) ?? "";
    const queueEntry = sessionStorage.getItem("lr_queue_entry") ?? "";
    const params = new URLSearchParams({ seat: String(seat) });
    if (invite) params.set("invite", invite);
    else if (queueEntry) params.set("queue_entry", queueEntry);

    if (!invite && !queueEntry) {
      // Host may already have secret from /start; connect anyway for bot-only fallback
      connect();
      return;
    }

    fetch(`/api/games/${gameId}/secret?${params}`)
      .then(r => r.json())
      .then(d => {
        if (d.secret) localStorage.setItem(secretKey, d.secret);
        connect();
      })
      .catch(() => connect());
  }, [gameId]);

  function addLog(lines: string[] | LogEntry[]) {
    if (!lines?.length) return;
    const entries: LogEntry[] = typeof lines[0] === "string"
      ? (lines as string[]).map(t => ({ text: t, ts: Date.now() }))
      : (lines as LogEntry[]);
    setLog(prev => [...prev, ...entries].slice(-80));
    setTimeout(() => logRef.current?.scrollTo({ top: 9999, behavior: "smooth" }), 50);
  }

  const handleEvent = useCallback((event: GameEvent) => {
    if (event.type === "error") {
      setWsError(event.message as string);
      setTimeout(() => setWsError(null), 4000);
      return;
    }

    dispatch(event);

    // Store snapshot for replay — skip chat events, keep meaningful state changes
    if (event.state && event.type !== "chat" && event.log?.length) {
      const label = event.log.find(l => !l.startsWith("💬") && !l.toLowerCase().includes("ended their turn")) ?? event.log[0];
      if (label) {
        stateHistoryRef.current = [...stateHistoryRef.current, { state: event.state as GameState, label }].slice(-500);
      }
    }

    if (event.log?.length) {
      addLog(event.log);

      // Build accounting ledger
      const acc = ledgerAccRef.current;
      for (const line of event.log) {
        if (!line || line.startsWith("💬")) continue;
        const rollMatch = line.match(/^(.+?) rolled (\d+)\+(\d+)=(\d+)/);
        if (rollMatch) {
          // Finalize previous day
          if (acc.currentDay) acc.days = [acc.currentDay, ...acc.days].slice(0, 60);
          const turnNum = (event.state as GameState | undefined)?.turnNumber ?? (acc.days.length + 1);
          acc.currentDay = {
            turn: turnNum,
            playerName: rollMatch[1],
            d1: +rollMatch[2],
            d2: +rollMatch[3],
            entries: [],
          };
        } else if (acc.currentDay) {
          const entry = parseLedgerEntry(line);
          if (entry) acc.currentDay.entries.push(entry);
        }
      }
      setLedger(acc.currentDay ? [acc.currentDay, ...acc.days] : acc.days);
    }

    if (Array.isArray(event.availableActions)) {
      setAvailableActions(event.availableActions);
    }

    const ev = event as GameEvent & { sessionMeta?: SessionMeta; ratingDeltas?: Record<number, { before: number; after: number }> };
    if (ev.sessionMeta) setSessionMeta(ev.sessionMeta);
    if (event.type === "rating_update" && ev.ratingDeltas) setRatingDeltas(ev.ratingDeltas);
    if (event.type === "meta_update" && ev.sessionMeta) setSessionMeta(ev.sessionMeta);

    setHistoryIndex(null);
  }, [seatIndex]);

  const handleConnection = useCallback((connected: boolean) => setWsConnected(connected), []);

  const { send } = useGameSocket(gameId, seatIndex, wsVersion, handleEvent, handleConnection);


  // Load initial state
  useEffect(() => {
    if (!gameId) return;
    fetch(`/api/games/${gameId}/state?seat=${seatIndex}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data?.state) {
          dispatch({ type: "snapshot", seq: 0, seatIndex: null, log: [], availableActions: data.availableActions ?? [], state: data.state });
          setAvailableActions(data.availableActions ?? []);
        }
      })
      .catch(() => {});
  }, [gameId, seatIndex]);

  // Auto-open inspector when I land on a new square
  const myPosition = gameState?.players.find(p => p.seatIndex === seatIndex)?.position;
  useEffect(() => {
    if (myPosition !== undefined) setSelectedSquare(myPosition);
  }, [myPosition]);

  // Reset bid input when a new auction starts
  const auctionPos = gameState?.auction?.position;
  const auctionHighBid = gameState?.auction?.highBid;
  useEffect(() => {
    // Auto-fill with the minimum valid bid whenever the auction or high bid changes
    if (auctionPos !== undefined) {
      setAuctionBidAmt(String((auctionHighBid ?? 0) + 1));
    }
  }, [auctionPos, auctionHighBid]);

  function act(action: string, params: Record<string, unknown> = {}) {
    setWsError(null);
    if (!send(action, params)) {
      setWsError("Not connected to game server — try refreshing the page");
    }
  }

  function confirmAct(msg: string, action: string, params: Record<string, unknown> = {}) {
    if (window.confirm(msg)) act(action, params);
  }

  const buildAndSendTrade = useCallback(() => {
    if (tradeTarget === null) return;
    const offered: TradeAsset[] = [...tradeOffered];
    const requested: TradeAsset[] = [...tradeRequested];
    const cashOffer = parseInt(tradeCashOffer);
    const cashRequest = parseInt(tradeCashRequest);
    if (!isNaN(cashOffer) && cashOffer > 0) offered.push({ type: "cash", amount: cashOffer });
    if (!isNaN(cashRequest) && cashRequest > 0) requested.push({ type: "cash", amount: cashRequest });
    if (offered.length === 0 && requested.length === 0) { setWsError("Trade cannot be empty"); return; }
    act("trade_create", { toSeat: tradeTarget, offered, requested });
    setTradeOpen(false);
  }, [tradeTarget, tradeOffered, tradeRequested, tradeCashOffer, tradeCashRequest, send]);

  // Keyboard navigation for replay
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const hist = stateHistoryRef.current;
      if (e.key === "ArrowLeft") {
        setHistoryIndex(i => {
          const cur = i === null ? hist.length - 1 : i;
          return Math.max(0, cur - 1);
        });
      } else if (e.key === "ArrowRight") {
        setHistoryIndex(i => {
          if (i === null) return null;
          return i >= hist.length - 1 ? null : i + 1;
        });
      } else if (e.key === "Escape") {
        setHistoryIndex(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Keyboard shortcuts: Escape closes overlays, Enter sends trade offer
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (ledgerOpen) { setLedgerOpen(false); return; }
        if (tradeOpen) { setTradeOpen(false); return; }
      }
      if (e.key === "Enter" && tradeOpen && tradeTarget !== null) {
        const active = document.activeElement;
        // Don't intercept Enter when typing in an input
        if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) return;
        if (window.confirm("Send this trade offer?")) buildAndSendTrade();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ledgerOpen, tradeOpen, tradeTarget, buildAndSendTrade]);

  // Use historical state when scrubbing, live state otherwise
  const displayState = historyIndex !== null ? stateHistoryRef.current[historyIndex]?.state ?? gameState : gameState;
  const isReviewing = historyIndex !== null;

  if (!gameState) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-white/40 animate-pulse">Loading game…</p>
      </main>
    );
  }

  if (gameState.isOver) {
    const w = gameState.players.find(p => p.seatIndex === gameState.winnerSeat);
    const myDelta = ratingDeltas[seatIndex];
    const teamWin = gameState.format === "2v2" && gameState.teamBySeat && gameState.winnerSeat != null
      ? teamLabel(gameState.teamBySeat[gameState.winnerSeat])
      : null;
    return (
      <main className="min-h-screen flex items-center justify-center" style={{ background: "var(--bg)", color: "var(--text)" }}>
        <div className="text-center space-y-4" style={{ maxWidth: 420, padding: 24 }}>
          <h1 style={{ fontSize: 32, fontWeight: 800 }}>Game Over</h1>
          <p style={{ fontSize: 18, color: "var(--text-muted)" }}>
            {teamWin ? `${teamWin} wins!` : `${w?.name ?? "Unknown"} wins!`}
          </p>
          {myDelta && (
            <p style={{ fontSize: 16, fontVariantNumeric: "tabular-nums" }}>
              Rating {myDelta.before} → <strong>{myDelta.after}</strong>
              <span style={{ color: myDelta.after >= myDelta.before ? "var(--success)" : "var(--danger)", marginLeft: 8 }}>
                ({myDelta.after >= myDelta.before ? "+" : ""}{myDelta.after - myDelta.before})
              </span>
            </p>
          )}
          <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 16 }}>
            <Link href={`/game/${gameId}/review`} style={{ padding: "10px 16px", background: "var(--surface-2)", border: "1px solid var(--border)", color: "var(--text)", textDecoration: "none", fontSize: 13 }}>Review game</Link>
            <Link href="/queue" style={{ padding: "10px 16px", background: "var(--accent)", color: "var(--button-primary-text)", textDecoration: "none", fontSize: 13, fontWeight: 700 }}>Play again</Link>
            <Link href="/history" style={{ padding: "10px 16px", background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text-muted)", textDecoration: "none", fontSize: 13 }}>History</Link>
          </div>
        </div>
      </main>
    );
  }

  // When reviewing, use the historical state for display
  const gs = displayState ?? gameState;
  const me = gs.players.find(p => p.seatIndex === seatIndex);
  const myTurn = gs.currentSeat === seatIndex && !isReviewing;
  // buy_property / decline_property live inside the inspector — remove from top panel
  const primaryActions = availableActions.filter(a =>
    ["roll_dice", "end_turn", "pay_bail", "use_goojf"].includes(a.id),
  );
  const buyAction = availableActions.find(a => a.id === "buy_property");
  const declineAction = availableActions.find(a => a.id === "decline_property");
  const managementActions = availableActions.filter(a =>
    ["build_house", "sell_house", "mortgage", "unmortgage"].includes(a.id),
  );

  function toggleAsset(list: TradeAsset[], setList: (v: TradeAsset[]) => void, asset: TradeAsset) {
    const exists = list.some(a => a.type === asset.type && (a.type !== "property" || a.position === asset.position));
    setList(exists ? list.filter(a => !(a.type === asset.type && (a.type !== "property" || a.position === asset.position))) : [...list, asset]);
  }

  const sendChat = () => {
    const msg = chatInput.trim();
    if (!msg) return;
    addLog([{ text: `💬 ${me?.name ?? "You"}: ${msg}`, ts: Date.now(), isChat: true }]);
    send("chat", { message: msg });
    setChatInput("");
  };

  const inspectedSq = selectedSquare !== null ? BOARD[selectedSquare] : null;
  const inspectedOwnerId = selectedSquare !== null ? gs.ownership[selectedSquare] : undefined;
  const inspectedOwner = inspectedOwnerId !== undefined
    ? gs.players.find(p => p.seatIndex === inspectedOwnerId)
    : null;
  const inspectedMortgaged = inspectedOwner?.mortgaged.includes(selectedSquare ?? -1) ?? false;
  const inspectedHouses = inspectedOwner?.houses[selectedSquare ?? -1] ?? 0;
  const isSpecialSquare = inspectedSq && !["property", "railroad", "utility"].includes(inspectedSq.type);

  // For railroad/utility: count how many the owner has
  const RR_POSITIONS = [5, 15, 25, 35];
  const UT_POSITIONS = [12, 28];
  const ownerRRCount = inspectedOwner
    ? RR_POSITIONS.filter(p => gs.ownership[p] === inspectedOwner.seatIndex && !(inspectedOwner.mortgaged.includes(p))).length
    : 0;
  const ownerUtilCount = inspectedOwner
    ? UT_POSITIONS.filter(p => gs.ownership[p] === inspectedOwner.seatIndex && !(inspectedOwner.mortgaged.includes(p))).length
    : 0;
  const lastDiceTotal = gs.lastRoll ? gs.lastRoll[0] + gs.lastRoll[1] : null;

  // Does the inspected property's owner have the full color set?
  const inspectedSqForSet = selectedSquare !== null ? BOARD[selectedSquare] : null;
  const inspectedOwnerHasSet = (() => {
    if (!inspectedOwner || !inspectedSqForSet?.color) return false;
    // Use the known color groups from board module
    const colorGroupMap: Record<string, number[]> = {
      purple: [1, 3], light_blue: [6, 8, 9], pink: [11, 13, 14],
      orange: [16, 18, 19], red: [21, 23, 24], yellow: [26, 27, 29],
      green: [31, 32, 34], dark_blue: [37, 39],
    };
    const group = colorGroupMap[inspectedSqForSet.color] ?? [];
    return group.every(pos => gs.ownership[pos] === inspectedOwner.seatIndex);
  })();

  return (
    <main className="game-layout force-dark" style={{ display: "flex", minHeight: "100vh", gap: 10, padding: 10, alignItems: "flex-start" }}>

      {!wsConnected && wsVersion > 0 && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, zIndex: 100,
          padding: "8px 16px", background: "rgba(127,29,29,0.9)", borderBottom: "1px solid rgba(239,68,68,0.4)",
          fontSize: 12, color: "#fca5a5", textAlign: "center",
        }}>
          Reconnecting to game server…
        </div>
      )}

      {/* ── Left: Leaderboard + Game Log ── */}
      <div className="game-left-sidebar" style={{ width: 220, display: "flex", flexDirection: "column", flexShrink: 0, position: "sticky", top: 10, maxHeight: "calc(100vh - 20px)" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 0, overflow: "hidden", maxHeight: "calc(100vh - 20px)" }}>
          {/* Compact standings — collapsible */}
          <div style={{ borderBottom: "1px solid rgba(255,255,255,0.1)", background: "rgba(0,0,0,0.3)" }}>
            <button onClick={() => setLeaderboardOpen(o => !o)}
              style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 12px 7px", background: "none", border: "none", cursor: "pointer" }}>
              <span style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: 1 }}>Standings · Round {gs.turnNumber + 1}</span>
              <span style={{ fontSize: 9, color: "rgba(255,255,255,0.2)" }}>{leaderboardOpen ? "▲" : "▼"}</span>
            </button>
            {leaderboardOpen && (
              <div style={{ padding: "0 10px 10px" }}>
                {[...gs.players]
                  .filter(p => !p.isBankrupt)
                  .map(p => ({ p, worth: netWorth(p, gs.ownership) }))
                  .sort((a, b) => b.worth - a.worth)
                  .map(({ p, worth }, rank) => {
                    const pColor = PLAYER_COLORS[p.seatIndex % PLAYER_COLORS.length];
                    const isMe = p.seatIndex === seatIndex;
                    const isExpanded = expandedStanding === p.seatIndex;
                    const propValue = worth - p.cash;
                    return (
                      <div key={p.seatIndex} style={{ marginBottom: 2 }}>
                        <button
                          onClick={() => setExpandedStanding(isExpanded ? null : p.seatIndex)}
                          style={{ width: "100%", display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", padding: "4px 0", textAlign: "left" }}>
                          <span style={{ fontSize: 10, color: rank === 0 ? "#fbbf24" : "var(--fg-dim)", width: 14, flexShrink: 0 }}>
                            {rank === 0 ? "🥇" : rank === 1 ? "🥈" : rank === 2 ? "🥉" : `${rank+1}.`}
                          </span>
                          <div style={{ width: 11, height: 11, borderRadius: "50%", background: pColor, flexShrink: 0, border: p.seatIndex === gs.currentSeat ? "1.5px solid white" : "none" }} />
                          <span style={{ flex: 1, fontSize: 11, color: isMe ? "var(--fg)" : "var(--fg-muted)", fontWeight: isMe ? 600 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {p.name}{isMe ? " ★" : ""}
                            {sessionMeta?.playerRatings?.[p.seatIndex] != null && (
                              <span style={{ marginLeft: 4, fontSize: 9, color: "var(--text-faint)", fontVariantNumeric: "tabular-nums" }}>
                                {sessionMeta.playerRatings[p.seatIndex]}
                              </span>
                            )}
                            {gs.teamBySeat && gs.format === "2v2" && (
                              <span style={{ marginLeft: 4, fontSize: 9, color: "var(--text-faint)" }}>({teamLabel(gs.teamBySeat[p.seatIndex])})</span>
                            )}
                          </span>
                          <span style={{ fontSize: 11, color: rank === 0 ? "#fbbf24" : "var(--fg-muted)", fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>${worth.toLocaleString()}</span>
                          <span style={{ fontSize: 8, color: "var(--fg-dim)", flexShrink: 0 }}>{isExpanded ? "▲" : "▼"}</span>
                        </button>

                        {/* Expanded breakdown */}
                        {isExpanded && (
                          <div style={{ paddingLeft: 20, paddingBottom: 6, borderLeft: `2px solid ${pColor}44`, marginLeft: 5, marginBottom: 4 }}>
                            {/* Cash */}
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "#4ade80", padding: "2px 0 4px" }}>
                              <span>💵 Cash</span>
                              <span style={{ fontVariantNumeric: "tabular-nums" }}>${p.cash.toLocaleString()}</span>
                            </div>
                            {/* Properties */}
                            {p.properties.length > 0 && (
                              <>
                                <div style={{ fontSize: 9, color: "var(--fg-dim)", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 3 }}>
                                  Properties · ${propValue.toLocaleString()} total
                                </div>
                                {p.properties.map(pos => {
                                  const sq = BOARD[pos];
                                  const isMort = p.mortgaged.includes(pos);
                                  const houses = p.houses[pos] ?? 0;
                                  const val = isMort ? (sq.mortgageValue ?? 0) : (sq.price ?? 0) + Math.floor(houses * (sq.houseCost ?? 0) * 0.5);
                                  const dot = sq.color ? COLOR_HEX[sq.color] : null;
                                  return (
                                    <button key={pos} onClick={e => { e.stopPropagation(); setSelectedSquare(pos); }}
                                      style={{ width: "100%", display: "flex", alignItems: "center", gap: 5, background: "none", border: "none", cursor: "pointer", padding: "1px 0" }}>
                                      {dot && <div style={{ width: 7, height: 7, borderRadius: "50%", background: dot, flexShrink: 0 }} />}
                                      <span style={{ flex: 1, fontSize: 10, color: isMort ? "var(--fg-dim)" : "var(--fg-muted)", textDecoration: isMort ? "line-through" : "none", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                        {sq.name}{houses === 5 ? " 🏨" : houses > 0 ? ` ${houses}🏠` : ""}
                                      </span>
                                      <span style={{ fontSize: 10, color: "#60a5fa", fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>${val.toLocaleString()}</span>
                                    </button>
                                  );
                                })}
                              </>
                            )}
                            {p.properties.length === 0 && (
                              <div style={{ fontSize: 10, color: "var(--fg-dim)", fontStyle: "italic" }}>No properties yet</div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>{/* end standings section */}

          {/* Chat — above game log */}
          <div style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }}>
            <button onClick={() => setChatOpen(o => !o)}
              style={{ width: "100%", padding: "7px 12px", background: "none", border: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 10, color: "rgba(255,255,255,0.25)", textTransform: "uppercase", letterSpacing: 1 }}>💬 Chat</span>
              <span style={{ fontSize: 9, color: "rgba(255,255,255,0.2)" }}>{chatOpen ? "▲" : "▼"}</span>
            </button>
            {chatOpen && (
              <div style={{ borderTop: "1px solid rgba(255,255,255,0.07)", padding: "6px 8px", display: "flex", gap: 6 }}>
                <input type="text" value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && sendChat()}
                  placeholder="Say something…"
                  style={{ flex: 1, padding: "5px 8px", borderRadius: 0, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", fontSize: 11, color: "white", outline: "none" }}
                />
                <button onClick={sendChat}
                  style={{ padding: "5px 10px", borderRadius: 0, background: "rgba(255,255,255,0.08)", fontSize: 11, color: "rgba(255,255,255,0.6)", cursor: "pointer", border: "none" }}>→</button>
              </div>
            )}
          </div>

          {/* Game Log */}
          <button onClick={() => setLogOpen(o => !o)}
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 12px 5px", borderTop: "1px solid rgba(255,255,255,0.07)", background: "none", border: "none", cursor: "pointer", width: "100%" }}>
            <span style={{ fontSize: 10, color: "var(--text-faint)", textTransform: "uppercase", letterSpacing: 1 }}>Game Log</span>
            <span style={{ fontSize: 9, color: "var(--text-faint)" }}>{logOpen ? "▲" : "▼"}</span>
          </button>
          {logOpen && (
            <div ref={logRef} style={{ flex: 1, overflowY: "auto", padding: "4px 0 8px" }}>
              {log.length === 0
                ? <p style={{ fontSize: 11, color: "var(--text-faint)", fontStyle: "italic", margin: "12px" }}>Awaiting first roll…</p>
                : [...log].reverse().map((entry, i) => (
                  <div key={i} style={{
                    fontSize: 10, padding: "2px 12px",
                    color: entry.isChat ? "#7dd3fc" : "rgba(255,255,255,0.55)",
                    borderBottom: "1px solid rgba(255,255,255,0.03)",
                  }}>
                    {entry.text}
                  </div>
                ))
              }
            </div>
          )}
        </div>
      </div>

      {/* ── Center: Board (pinch-to-zoom via touch-action + overflow) ── */}
      <div className="game-board-col" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start", position: "sticky", top: 10, overflow: "auto", touchAction: "pinch-zoom", gap: 8 }}>
        {/* Replay controls */}
        {(() => {
          const hist = stateHistoryRef.current;
          const total = hist.length;
          return (
            <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 8px", borderRadius: 0, background: isReviewing ? "rgba(251,191,36,0.1)" : "rgba(255,255,255,0.03)", border: isReviewing ? "1px solid rgba(251,191,36,0.3)" : "1px solid rgba(255,255,255,0.07)", width: "min(100%, calc(100vh - 20px))", boxSizing: "border-box" }}>
              <button onClick={() => setHistoryIndex(i => Math.max(0, (i ?? hist.length) - 1))} disabled={total === 0}
                style={{ fontSize: 14, background: "none", border: "none", cursor: total > 0 ? "pointer" : "not-allowed", color: total > 0 ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.15)", padding: "0 4px", lineHeight: 1 }}>‹</button>
              <div style={{ flex: 1, textAlign: "center" }}>
                {isReviewing ? (
                  <span style={{ fontSize: 9, color: "#fbbf24", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block" }}>
                    {historyIndex! + 1}/{total} · {hist[historyIndex!]?.label}
                  </span>
                ) : (
                  <span style={{ fontSize: 9, color: "rgba(255,255,255,0.2)" }}>← → to review history</span>
                )}
              </div>
              <button onClick={() => setHistoryIndex(i => { if (i === null) return null; return i >= hist.length - 1 ? null : i + 1; })} disabled={!isReviewing}
                style={{ fontSize: 14, background: "none", border: "none", cursor: isReviewing ? "pointer" : "not-allowed", color: isReviewing ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.15)", padding: "0 4px", lineHeight: 1 }}>›</button>
              {isReviewing && (
                <button onClick={() => setHistoryIndex(null)}
                  style={{ fontSize: 9, fontWeight: 700, color: "#4ade80", background: "rgba(74,222,128,0.1)", border: "1px solid rgba(74,222,128,0.3)", borderRadius: 0, padding: "2px 6px", cursor: "pointer" }}>
                  ▶
                </button>
              )}
            </div>
          );
        })()}

        <div style={{ width: "min(100%, calc(100vh - 60px))", aspectRatio: "1 / 1", minWidth: 320, flexShrink: 0 }}>
          <GameBoard
            gameState={gs as import("@/lib/game/types").GameState}
            seatIndex={seatIndex}
            onSquareClick={pos => setSelectedSquare(prev => prev === pos ? null : pos)}
            onPlayerSquareClick={pos => setSelectedSquare(pos)}
            pieces={buildPieceMap(
              gs.players.map(p => ({ seatIndex: p.seatIndex, isBot: p.seatIndex !== seatIndex })),
              humanPiece,
            )}
            lastLog={[...log].reverse().find(e => !e.isChat && !e.text.toLowerCase().includes("ended their turn") && !e.text.startsWith("💬"))?.text}
            selectedSquare={selectedSquare ?? undefined}
            onProposeTrade={(toSeat) => { setTradeTarget(toSeat); setTradeOpen(true); }}
            onOpenLedger={(seat) => { setLedgerSeat(seat); setLedgerOpen(true); }}
          />
        </div>
      </div>

      {/* ── Right sidebar ── */}
      <div className="game-right-sidebar" style={{ width: 295, display: "flex", flexDirection: "column", gap: 8, overflowY: "auto", flexShrink: 0, position: "sticky", top: 10, maxHeight: "calc(100vh - 20px)" }}>

        {/* ── Turn phase banner — always answers "what do I do now?" ── */}
        {(() => {
          const phase = gs.turnPhase;
          const currentPlayer = gs.players.find(p => p.seatIndex === gs.currentSeat);
          const auctionPlayer = phase === "auction" && gs.auction
            ? gs.players.find(p => p.seatIndex === gs.auction!.activeSeat)
            : null;

          let icon = "", title = "", sub = "", accent = "rgba(255,255,255,0.08)", border = "rgba(255,255,255,0.12)";

          if (gs.isOver) {
            const winner = gs.players.find(p => p.seatIndex === gs.winnerSeat);
            icon = "🏆"; title = `${winner?.name ?? "Someone"} wins!`; sub = "Game over";
            accent = "rgba(74,222,128,0.10)"; border = "rgba(74,222,128,0.35)";
          } else if (myTurn) {
            if (phase === "pre_roll") {
              icon = "🎲"; title = "Your turn — roll the dice"; sub = "You can also propose a trade before rolling";
              accent = "rgba(74,222,128,0.10)"; border = "rgba(74,222,128,0.4)";
            } else if (phase === "pending_buy") {
              const sq = BOARD[me?.position ?? 0];
              const sqColor = sq?.color ? COLOR_HEX[sq.color] : undefined;
              icon = "🏘️";
              title = `Buy ${sq?.name ?? "property"}?`;
              sub = `$${sq?.price ?? "?"} — or decline to start an auction`;
              accent = sqColor ? `${sqColor}18` : "rgba(96,165,250,0.10)";
              border = sqColor ? `${sqColor}66` : "rgba(96,165,250,0.4)";
            } else if (phase === "post_roll") {
              icon = "✅"; title = "Post-roll — you're done moving"; sub = "Build, trade, manage properties, or end your turn";
              accent = "rgba(74,222,128,0.08)"; border = "rgba(74,222,128,0.25)";
            } else if (phase === "pending_jail") {
              icon = "🔒"; title = "You're in jail"; sub = "Roll for doubles, pay $50 bail, or use a Get Out of Jail Free card";
              accent = "rgba(251,146,60,0.10)"; border = "rgba(251,146,60,0.4)";
            } else if (phase === "pending_payment") {
              const amt = gs.pendingPayment?.amount ?? 0;
              icon = "💸"; title = `You owe $${amt}`; sub = "Sell houses or mortgage properties to raise cash, then pay";
              accent = "rgba(248,113,113,0.12)"; border = "rgba(248,113,113,0.5)";
            } else if (phase === "auction") {
              const sq = BOARD[gs.auction?.position ?? 0];
              icon = "🔨"; title = `Auction — ${sq?.name ?? "property"}`; sub = `Your bid or pass`;
              accent = "rgba(250,204,21,0.10)"; border = "rgba(250,204,21,0.4)";
            }
          } else {
            if (phase === "auction" && auctionPlayer) {
              const sq = BOARD[gs.auction?.position ?? 0];
              icon = "🔨"; title = `Auction: ${sq?.name ?? "property"}`; sub = `Waiting for ${auctionPlayer.name} to bid or pass`;
              accent = "rgba(250,204,21,0.08)"; border = "rgba(250,204,21,0.25)";
            } else {
              icon = "⏳"; title = `${currentPlayer?.name ?? "Opponent"}'s turn`; sub = phaseName(phase);
              accent = "rgba(255,255,255,0.04)"; border = "rgba(255,255,255,0.1)";
            }
          }

          const rollAction = myTurn && phase === "pre_roll" ? primaryActions.find(a => a.id === "roll_dice") : null;
          return (
            <div style={{ background: accent, border: `1px solid ${border}`, borderRadius: 0, padding: "12px 13px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: rollAction ? 10 : 0 }}>
                <span style={{ fontSize: 20, lineHeight: 1, flexShrink: 0 }}>{icon}</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: "white", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.45)", marginTop: 1 }}>{sub}</div>
                </div>
              </div>
              {rollAction && (
                <button onClick={() => act("roll_dice")} disabled={rollAction.disabled}
                  style={{ width: "100%", padding: "11px", borderRadius: 0, fontWeight: 800, fontSize: 14, cursor: "pointer", background: "white", color: "black", border: "none", opacity: rollAction.disabled ? 0.4 : 1 }}>
                  🎲 Roll Dice
                </button>
              )}
            </div>
          );
        })()}

        {/* Property Deed — auto-shown on landing, clickable on board */}
        {inspectedSq && (
          <div style={{ background: "rgba(12,12,22,0.97)", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 0, padding: "14px 14px 10px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4, color: inspectedSq.color ? COLOR_HEX[inspectedSq.color] ?? "white" : "white", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {inspectedSq.name}
                  {inspectedSq.color && COLOR_DISPLAY_NAME[inspectedSq.color] && (
                    <span style={{
                      fontSize: 10, fontWeight: 700, letterSpacing: 0.5,
                      padding: "1px 6px", borderRadius: 0,
                      background: `${COLOR_HEX[inspectedSq.color]}22`,
                      border: `1px solid ${COLOR_HEX[inspectedSq.color]}66`,
                      color: COLOR_HEX[inspectedSq.color],
                      textTransform: "uppercase",
                    }}>
                      {COLOR_DISPLAY_NAME[inspectedSq.color]}
                    </span>
                  )}
                </div>
                {inspectedOwner ? (() => {
                  const paidPrice = inspectedOwner.purchasePrices?.[selectedSquare ?? -1];
                  const marketPrice = inspectedSq.price;
                  const ownerColor = PLAYER_COLORS[inspectedOwner.seatIndex % PLAYER_COLORS.length];
                  return (
                    <div style={{ fontSize: 11, color: ownerColor }}>
                      Owned by {inspectedOwner.seatIndex === seatIndex ? "you" : inspectedOwner.name}
                      {inspectedMortgaged && <span style={{ color: "#f59e0b", marginLeft: 6 }}>· Mortgaged</span>}
                      {paidPrice !== undefined && marketPrice && (
                        <span style={{ color: "rgba(255,255,255,0.35)", marginLeft: 6 }}>
                          · Paid ${paidPrice}
                          {paidPrice !== marketPrice && <span style={{ color: paidPrice < marketPrice ? "#4ade80" : "#f87171", marginLeft: 4 }}>
                            ({paidPrice < marketPrice ? `$${marketPrice - paidPrice} below` : `$${paidPrice - marketPrice} above`} market)
                          </span>}
                        </span>
                      )}
                    </div>
                  );
                })() : inspectedSq.price ? (
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>Unowned · Market ${inspectedSq.price}</div>
                ) : null}
              </div>
              <button onClick={() => setSelectedSquare(null)} style={{ fontSize: 14, color: "rgba(255,255,255,0.25)", background: "none", border: "none", cursor: "pointer", padding: "0 2px", flexShrink: 0 }}>✕</button>
            </div>

            {isSpecialSquare && inspectedSq && (
              <div style={{ marginBottom: 10, paddingBottom: 10, borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
                <SquareInfoBody sq={inspectedSq} gameState={gs} />
              </div>
            )}

            {/* Status line: houses / hotel */}
            {inspectedOwner && !inspectedMortgaged && inspectedSq.type === "property" && (
              <div style={{ fontSize: 11, marginBottom: 8, color: "#4ade80" }}>
                {inspectedHouses === 5 ? "🏨 Hotel" : inspectedHouses > 0 ? `${inspectedHouses} 🏠` : "No houses"}
              </div>
            )}

            {/* Color property rent table */}
            {inspectedSq.type === "property" && inspectedSq.rent && (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, marginBottom: 8 }}>
                <tbody>
                  {([
                    ["No house", inspectedSq.rent[0], 0],
                    ["Color set (no houses)", inspectedSq.rent[0] * 2, -1],
                    ["1 house", inspectedSq.rent[1], 1],
                    ["2 houses", inspectedSq.rent[2], 2],
                    ["3 houses", inspectedSq.rent[3], 3],
                    ["4 houses", inspectedSq.rent[4], 4],
                    ["Hotel", inspectedSq.rent[5], 5],
                  ] as [string, number, number][]).map(([label, val, level], i) => {
                    const active = inspectedOwner && !inspectedMortgaged && (
                      level === -1
                        ? inspectedHouses === 0 && inspectedOwnerHasSet   // color set: monopoly + no houses
                        : level === 0
                          ? inspectedHouses === 0 && !inspectedOwnerHasSet // no house: 0 houses, no monopoly
                          : inspectedHouses === level                       // 1-4 + hotel: exact match
                    );
                    return (
                      <tr key={i} style={{ background: active ? "rgba(74,222,128,0.1)" : "transparent" }}>
                        <td style={{ color: active ? "#4ade80" : "rgba(255,255,255,0.4)", padding: "2px 0", fontWeight: active ? 600 : 400 }}>{label}</td>
                        <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: active ? "#4ade80" : "rgba(255,255,255,0.85)", fontWeight: active ? 700 : 400 }}>${val}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* Railroad rent — based on how many owner has */}
            {inspectedSq.type === "railroad" && (
              <>
                {inspectedMortgaged
                  ? <div style={{ fontSize: 11, color: "#f59e0b", marginBottom: 8 }}>⚠ Mortgaged — no rent</div>
                  : <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, marginBottom: 8 }}>
                      <tbody>
                        {([["1 railroad owned", 25, 1], ["2 railroads owned", 50, 2], ["3 railroads owned", 100, 3], ["4 railroads owned", 200, 4]] as [string, number, number][]).map(([label, rent, count], i) => {
                          const active = inspectedOwner && ownerRRCount === count;
                          return (
                            <tr key={i} style={{ background: active ? "rgba(74,222,128,0.1)" : "transparent" }}>
                              <td style={{ color: active ? "#4ade80" : "rgba(255,255,255,0.4)", padding: "2px 0", fontWeight: active ? 600 : 400 }}>{label}</td>
                              <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: active ? "#4ade80" : "rgba(255,255,255,0.85)", fontWeight: active ? 700 : 400 }}>${rent}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                }
              </>
            )}

            {/* Utility rent — 4x or 10x dice */}
            {inspectedSq.type === "utility" && (
              <>
                {inspectedMortgaged
                  ? <div style={{ fontSize: 11, color: "#f59e0b", marginBottom: 8 }}>⚠ Mortgaged — no rent</div>
                  : <div style={{ fontSize: 11, marginBottom: 8 }}>
                      {([["1 utility owned", 4, 1], ["2 utilities owned", 10, 2]] as [string, number, number][]).map(([label, factor, count], i) => {
                        const active = inspectedOwner && ownerUtilCount === count;
                        return (
                          <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0", background: active ? "rgba(74,222,128,0.1)" : "transparent", borderRadius: 0 }}>
                            <span style={{ color: active ? "#4ade80" : "rgba(255,255,255,0.4)", fontWeight: active ? 600 : 400 }}>{label} ({factor}× dice)</span>
                            <span style={{ fontVariantNumeric: "tabular-nums", color: active ? "#4ade80" : "rgba(255,255,255,0.8)", fontWeight: active ? 700 : 400 }}>
                              {lastDiceTotal ? `= $${lastDiceTotal * factor}` : `${factor}× roll`}
                            </span>
                          </div>
                        );
                      })}
                      {lastDiceTotal && <div style={{ fontSize: 10, color: "rgba(255,255,255,0.25)", marginTop: 4 }}>Last roll was {lastDiceTotal}</div>}
                    </div>
                }
              </>
            )}

            {/* Footer: price card + mortgage values */}
            <div style={{ paddingTop: 8, borderTop: "1px solid rgba(255,255,255,0.07)", display: "flex", flexDirection: "column", gap: 5 }}>
              {inspectedSq.price && (
                <div style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
                  <span style={{ fontSize: 11, color: "rgba(255,255,255,0.65)", fontWeight: 600 }}>MSRP</span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "white", fontVariantNumeric: "tabular-nums" }}>${inspectedSq.price}</span>
                  {inspectedSq.mortgageValue && (
                    <span style={{ fontSize: 10, color: "rgba(255,255,255,0.28)", marginLeft: "auto" }}>Mortgage ${inspectedSq.mortgageValue} · Lift ${Math.floor(inspectedSq.mortgageValue * 1.1)}</span>
                  )}
                </div>
              )}
              {inspectedSq.houseCost && (
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.28)" }}>
                  House ${inspectedSq.houseCost} · Hotel ${inspectedSq.houseCost}
                </div>
              )}
              {!inspectedSq.price && inspectedSq.mortgageValue && (
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", display: "flex", gap: 14 }}>
                  <span>Mortgage ${inspectedSq.mortgageValue}</span>
                  <span>Unmortgage ${Math.floor(inspectedSq.mortgageValue * 1.1)}</span>
                </div>
              )}
            </div>

            {/* Propose Trade — when inspecting another player's property */}
            {inspectedOwner && inspectedOwner.seatIndex !== seatIndex && !gs.isOver && (
              <button
                onClick={() => { setTradeTarget(inspectedOwner.seatIndex); setTradeRequested([{ type: "property", position: selectedSquare! }]); setTradeOpen(true); }}
                disabled={!myTurn}
                title={myTurn ? `Propose a trade with ${inspectedOwner.name}` : "You can only propose trades on your turn"}
                style={{ marginTop: 8, width: "100%", padding: "9px", borderRadius: 0, fontSize: 12, fontWeight: 600, cursor: myTurn ? "pointer" : "not-allowed", opacity: myTurn ? 1 : 0.4, background: "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.4)", color: "#a5b4fc" }}>
                🤝 Trade for {inspectedSq.name}
              </button>
            )}

            {/* Buy / Decline — shown when pending_buy and we're on this square */}
            {myTurn && buyAction && gs.turnPhase === "pending_buy" && (
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                <button onClick={() => confirmAct(`${buyAction.label}?`, "buy_property")} disabled={buyAction.disabled}
                  style={{ padding: "11px", borderRadius: 0, fontWeight: 700, fontSize: 13, cursor: buyAction.disabled ? "not-allowed" : "pointer", opacity: buyAction.disabled ? 0.4 : 1, background: "white", color: "black", border: "none" }}>
                  {buyAction.label}
                </button>
                {declineAction && (
                  <button onClick={() => act("decline_property")}
                    style={{ padding: "9px", borderRadius: 0, fontSize: 12, cursor: "pointer", background: "transparent", color: "rgba(255,255,255,0.5)", border: "1px solid rgba(255,255,255,0.15)" }}>
                    {declineAction.label}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Jail banner */}
        {me?.inJail && (
          <div style={{ background: "rgba(251,146,60,0.12)", border: "1px solid rgba(251,146,60,0.4)", borderRadius: 0, padding: "10px 12px", display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 22 }}>🔒</span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13, color: "#fb923c" }}>In Jail</div>
              <div style={{ fontSize: 11, color: "rgba(251,146,60,0.65)" }}>Turn {(me.jailTurns ?? 0) + 1} of 3 — roll doubles, pay $50, or use GOOJF card</div>
            </div>
          </div>
        )}

        {/* ── Incoming trade alerts — compact notification; full detail in floating window ── */}
        {(gs.pendingTrades ?? []).filter(t => t.toSeat === seatIndex && t.status === "pending").map(trade => {
          const from = gs.players.find(p => p.seatIndex === trade.fromSeat);
          const alreadyOpen = openTradeWindows.includes(trade.id);
          return (
            <div key={trade.id} style={{ background: "rgba(99,102,241,0.12)", border: "2px solid rgba(99,102,241,0.5)", padding: "10px 14px", display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 16, flexShrink: 0 }}>🤝</span>
              <span style={{ flex: 1, fontSize: 12, fontWeight: 600, color: "white", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                Trade offer from {from?.name}
              </span>
              <button
                onClick={() => setOpenTradeWindows(s => alreadyOpen ? s.filter(id => id !== trade.id) : [...s, trade.id])}
                style={{ fontSize: 11, padding: "4px 10px", background: alreadyOpen ? "rgba(99,102,241,0.3)" : "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.5)", color: "#a5b4fc", cursor: "pointer", flexShrink: 0 }}>
                {alreadyOpen ? "Opened ↗" : "Open ↗"}
              </button>
            </div>
          );
        })}

        {/* Player card + dice side by side */}
        <div style={{ border: "1px solid rgba(255,255,255,0.1)", borderRadius: 0, padding: "12px", display: "flex", gap: 12, alignItems: "flex-start" }}>
          {/* Left: player info */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 5 }}>
              <div style={{ width: 20, height: 20, borderRadius: "50%", background: PLAYER_COLORS[seatIndex % PLAYER_COLORS.length], border: "2px solid white", boxShadow: `0 0 6px ${PLAYER_COLORS[seatIndex % PLAYER_COLORS.length]}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9, fontWeight: 900, color: "#000", flexShrink: 0 }}>{seatIndex + 1}</div>
              <span style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>{me?.name} <span style={{ color: "rgba(255,255,255,0.2)" }}>· you</span></span>
            </div>
            <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: -0.5, fontVariantNumeric: "tabular-nums" }}>${me?.cash.toLocaleString() ?? "—"}</div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginTop: 1 }}>{me ? SQUARE_NAMES[me.position] : "—"}</div>
          </div>

          {/* Right: round + dice */}
          <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
              <span style={{ fontSize: 9, color: "rgba(255,255,255,0.2)", textTransform: "uppercase", letterSpacing: 0.4 }}>Round {gs.turnNumber + 1}</span>
              {myTurn
                ? <span style={{ fontSize: 9, fontWeight: 700, color: "#4ade80", background: "rgba(74,222,128,0.15)", padding: "2px 7px", borderRadius: 0, border: "1px solid rgba(74,222,128,0.3)", animation: "pulse 2s infinite" }}>● Your turn</span>
                : <span style={{ fontSize: 9, color: "rgba(255,255,255,0.3)" }}>{gs.players[gs.currentSeat]?.name}&apos;s turn</span>
              }
              {sessionMeta?.turnClock && (
                <>
                  <TurnClock
                    deadlineAt={sessionMeta.turnClock.deadlineAt}
                    timerMode={sessionMeta.timerMode ?? sessionMeta.turnClock.timerMode ?? "none"}
                    activeSeat={sessionMeta.turnClock.activeSeat}
                    mySeat={seatIndex}
                    playerName={gs.players[sessionMeta.turnClock.activeSeat]?.name}
                  />
                  {sessionMeta.timerMode && sessionMeta.timerMode !== "none" && (
                    <span style={{ fontSize: 9, color: "rgba(255,255,255,0.25)", maxWidth: 140, textAlign: "right", lineHeight: 1.3 }}>
                      Time up → auto roll &amp; end turn
                    </span>
                  )}
                </>
              )}
            </div>
            {gs.lastRoll && (
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span style={{ fontSize: 22, lineHeight: 1 }}>{DICE_FACE[gs.lastRoll[0]]}</span>
                <span style={{ fontSize: 22, lineHeight: 1 }}>{DICE_FACE[gs.lastRoll[1]]}</span>
                <span style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginLeft: 2 }}>= {gs.lastRoll[0] + gs.lastRoll[1]}</span>
                {gs.lastRoll[0] === gs.lastRoll[1] && <span style={{ fontSize: 9, fontWeight: 700, color: "#fbbf24" }}>DBL</span>}
              </div>
            )}
          </div>
        </div>

        {/* Auction panel */}
        {gs.turnPhase === "auction" && gs.auction && (() => {
          const auction = gs.auction;
          const sq = BOARD[auction.position];
          const iMyBid = auction.activeSeat === seatIndex && !auction.passed.includes(seatIndex);
          const bidAct = availableActions.find(a => a.id === "auction_bid");
          const passAct = availableActions.find(a => a.id === "auction_pass");
          const minBid = auction.highBid + 1;
          const highBidderName = auction.highBidder !== null ? gs.players[auction.highBidder]?.name : null;
          const activeName = gs.players[auction.activeSeat]?.name;
          const parsedBid = parseInt(auctionBidAmt, 10);
          const bidTooLow = !isNaN(parsedBid) && parsedBid <= auction.highBid;
          const bidValid = !isNaN(parsedBid) && parsedBid >= minBid;
          return (
            <div style={{ border: "1px solid rgba(251,191,36,0.4)", borderRadius: 0, padding: "12px 14px", background: "rgba(251,191,36,0.06)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#fbbf24", letterSpacing: 1, textTransform: "uppercase" }}>🔨 Auction — {sq?.name}</div>
                {sq?.price && <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)" }}>Market ${sq.price}</div>}
              </div>
              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.7)", marginBottom: 4 }}>
                {auction.highBid > 0 ? `High bid: $${auction.highBid} by ${highBidderName}` : "No bids yet — starts at $1"}
              </div>
              {!iMyBid && (
                <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>Waiting for {activeName}...</div>
              )}
              {iMyBid && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input
                      type="number" value={auctionBidAmt}
                      onChange={e => setAuctionBidAmt(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter" && bidValid) act("auction_bid", { amount: parsedBid }); }}
                      placeholder={`Min $${minBid}`}
                      autoFocus
                      style={{ flex: 1, padding: "8px 10px", borderRadius: 0, background: "rgba(255,255,255,0.06)", border: `1px solid ${bidTooLow ? "rgba(239,68,68,0.6)" : "rgba(255,255,255,0.15)"}`, color: "white", fontSize: 13 }}
                    />
                    <button
                      onClick={() => { if (bidValid) act("auction_bid", { amount: parsedBid }); }}
                      disabled={!bidAct || !!bidAct.disabled || !bidValid}
                      style={{ padding: "8px 14px", borderRadius: 0, fontWeight: 700, fontSize: 13, cursor: bidValid ? "pointer" : "not-allowed", background: "white", color: "black", border: "none", opacity: bidValid ? 1 : 0.35 }}>
                      Bid {bidValid ? `$${parsedBid}` : "—"}
                    </button>
                  </div>
                  {bidTooLow && (
                    <div style={{ fontSize: 11, color: "#f87171" }}>Must bid more than ${auction.highBid} (current high bid)</div>
                  )}
                  {passAct && (
                    <button onClick={() => act("auction_pass")}
                      style={{ padding: "7px", borderRadius: 0, fontSize: 12, cursor: "pointer", background: "transparent", color: "rgba(255,255,255,0.5)", border: "1px solid rgba(255,255,255,0.15)" }}>
                      Pass
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Pending payment panel */}
        {gs.turnPhase === "pending_payment" && gs.pendingPayment && myTurn && (() => {
          const payment = gs.pendingPayment!;
          const creditorName = payment.toSeat !== null ? gs.players[payment.toSeat]?.name : "the bank";
          const me = gs.players.find(p => p.seatIndex === seatIndex);
          const myCash = me?.cash ?? 0;
          const stillNeed = Math.max(0, payment.amount - myCash);
          const canPay = myCash >= payment.amount;
          const payAct = availableActions.find(a => a.id === "pay_debt");
          const bkAct = availableActions.find(a => a.id === "declare_bankruptcy");
          // Collect sell/mortgage options from availableActions
          const sellActions = availableActions.filter(a => a.id === "sell_house");
          const mortgageActions = availableActions.filter(a => a.id === "mortgage");
          return (
            <div style={{ border: "1px solid rgba(239,68,68,0.5)", borderRadius: 0, padding: "12px 14px", background: "rgba(239,68,68,0.07)" }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#f87171", letterSpacing: 1, textTransform: "uppercase", marginBottom: 8 }}>⚠ Payment Due</div>
              <div style={{ fontSize: 13, color: "rgba(255,255,255,0.85)", marginBottom: 2 }}>
                You owe <span style={{ fontWeight: 700, color: "#f87171" }}>${payment.amount}</span> to {creditorName}
              </div>
              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginBottom: 8 }}>
                You have <span style={{ color: stillNeed > 0 ? "#f87171" : "#4ade80", fontWeight: 600 }}>${myCash}</span>
                {stillNeed > 0 && <> — need <span style={{ color: "#f87171", fontWeight: 700 }}>${stillNeed} more</span></>}
              </div>

              {/* Raise cash options */}
              {(sellActions.length > 0 || mortgageActions.length > 0) && !canPay && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>Ways to raise cash:</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {sellActions.map(a => (
                      <button key={a.id + JSON.stringify(a.params)} onClick={() => act(a.id, a.params ?? {})}
                        style={{ display: "flex", justifyContent: "space-between", padding: "6px 10px", borderRadius: 0, fontSize: 11, cursor: "pointer", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "#4ade80", textAlign: "left" }}>
                        <span>{a.label}</span>
                      </button>
                    ))}
                    {mortgageActions.map(a => (
                      <button key={a.id + JSON.stringify(a.params)} onClick={() => act(a.id, a.params ?? {})}
                        style={{ display: "flex", justifyContent: "space-between", padding: "6px 10px", borderRadius: 0, fontSize: 11, cursor: "pointer", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "#60a5fa", textAlign: "left" }}>
                        <span>{a.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {payAct && (
                  <button onClick={() => act("pay_debt")} disabled={!!payAct.disabled} title={payAct.disabledReason}
                    style={{ padding: "10px", borderRadius: 0, fontWeight: 700, fontSize: 13, cursor: payAct.disabled ? "not-allowed" : "pointer", background: canPay ? "white" : "rgba(255,255,255,0.15)", color: canPay ? "black" : "rgba(255,255,255,0.3)", border: "none", opacity: payAct.disabled ? 0.5 : 1 }}>
                    {canPay ? `✓ Pay $${payment.amount}` : `Pay $${payment.amount} (need $${stillNeed} more)`}
                  </button>
                )}
                {bkAct && (
                  <button onClick={() => act("declare_bankruptcy")}
                    style={{ padding: "8px", borderRadius: 0, fontSize: 12, cursor: "pointer", background: "transparent", color: "#fca5a5", border: "1px solid rgba(239,68,68,0.35)" }}>
                    Declare Bankruptcy — forfeit all assets
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Primary actions — buy/decline excluded (they live in the Property Deed card above) */}
        {myTurn && primaryActions.filter(a => a.id !== "roll_dice" && a.id !== "buy_property" && a.id !== "decline_property").length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {primaryActions.filter(a => a.id !== "roll_dice" && a.id !== "buy_property" && a.id !== "decline_property").map(a => (
              <button key={a.id + JSON.stringify(a.params)} onClick={() => act(a.id, a.params ?? {})} disabled={a.disabled} title={a.disabledReason}
                style={{
                  padding: "12px", borderRadius: 0, fontWeight: 700, fontSize: 13, cursor: a.disabled ? "not-allowed" : "pointer", opacity: a.disabled ? 0.4 : 1,
                  background: a.style === "primary" ? "white" : a.style === "danger" ? "#dc2626" : "transparent",
                  color: a.style === "primary" ? "black" : "white",
                  border: a.style === "secondary" ? "1px solid rgba(255,255,255,0.2)" : "none",
                }}>
                {a.label}
              </button>
            ))}
          </div>
        )}

        {/* Trade button — always available on your turn when others alive */}
        {myTurn && !gs.isOver && gs.players.filter(p => !p.isBankrupt && p.seatIndex !== seatIndex).length > 0 && (
          <button onClick={() => { setTradeOpen(true); setTradeTarget(null); }}
            style={{ padding: "10px", borderRadius: 0, fontSize: 12, fontWeight: 600, cursor: "pointer", background: "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.4)", color: "#a5b4fc" }}>
            🤝 Propose Trade
          </button>
        )}

        {/* ⋯ Danger menu — resign / end game tucked away */}
        {!gs.isOver && (
          <div style={{ position: "relative" }}>
            <button onClick={() => setShowDangerMenu(v => !v)}
              style={{ fontSize: 11, color: "rgba(255,255,255,0.25)", background: "none", border: "none", cursor: "pointer", width: "100%", textAlign: "right", padding: "2px 0" }}>
              ··· options
            </button>
            {showDangerMenu && (
              <div style={{ position: "absolute", bottom: "calc(100% + 4px)", right: 0, background: "#1a1a1a", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 0, padding: 8, zIndex: 50, display: "flex", flexDirection: "column", gap: 6, minWidth: 200 }}>
                {/* Bot speed control */}
                <div>
                  <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 4, padding: "0 4px" }}>Bot Speed</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 3 }}>
                    {([ ["fast", "⚡ Turbo"], ["normal", "⏱ Normal"], ["slow", "🐢 Slow"], ["very_slow", "🔬 Study"] ] as const).map(([level, label]) => (
                      <button key={level}
                        onClick={() => { setBotSpeed(level); act("set_bot_speed", { level }); }}
                        style={{ padding: "5px 8px", borderRadius: 0, fontSize: 10, cursor: "pointer", textAlign: "center",
                          background: botSpeed === level ? "rgba(192,154,72,0.2)" : "transparent",
                          border: botSpeed === level ? "1px solid rgba(192,154,72,0.6)" : "1px solid rgba(255,255,255,0.1)",
                          color: botSpeed === level ? "#818cf8" : "rgba(255,255,255,0.5)" }}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ borderTop: "1px solid rgba(255,255,255,0.07)", paddingTop: 4, display: "flex", flexDirection: "column", gap: 4 }}>
                  {(sessionMeta?.isPractice || sessionMeta?.isPrivate) && (
                  <button onClick={() => { setAiTakeover(v => { const next = !v; act("set_ai_takeover", { enabled: next }); return next; }); setShowDangerMenu(false); }}
                    style={{ padding: "7px 12px", borderRadius: 0, fontSize: 11, cursor: "pointer", background: aiTakeover ? "rgba(99,102,241,0.15)" : "transparent", border: "1px solid rgba(99,102,241,0.3)", color: "#a5b4fc", textAlign: "left" }}>
                    🤖 {aiTakeover ? "Disable AI takeover" : "Let AI play for me"}
                  </button>
                  )}
                  {!gs.players[seatIndex]?.isBankrupt && (
                    <button onClick={() => { setShowDangerMenu(false); if (confirm("Resign? You will be eliminated and assets returned to the bank.")) act("resign", {}); }}
                      style={{ padding: "7px 12px", borderRadius: 0, fontSize: 11, cursor: "pointer", background: "transparent", border: "1px solid rgba(239,68,68,0.3)", color: "rgba(239,68,68,0.7)", textAlign: "left" }}>
                      🏳 Resign
                    </button>
                  )}
                  {seatIndex === 0 && (
                    <button onClick={() => { setShowDangerMenu(false); if (confirm("End the game now? Winner decided by net worth.")) act("force_end", {}); }}
                      style={{ padding: "7px 12px", borderRadius: 0, fontSize: 11, cursor: "pointer", background: "transparent", border: "1px solid rgba(239,68,68,0.15)", color: "rgba(239,68,68,0.45)", textAlign: "left" }}>
                      End Game
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {wsError && (
          <div style={{ padding: "8px 12px", borderRadius: 0, background: "rgba(127,29,29,0.5)", border: "1px solid rgba(239,68,68,0.3)", fontSize: 11, color: "#fca5a5" }}>⚠ {wsError}</div>
        )}

        {/* Management actions — split into Build/Sell and Mortgage */}
        {myTurn && managementActions.length > 0 && (() => {
          const buildSell = managementActions.filter(a => a.id === "build_house" || a.id === "sell_house");
          const mortgageActions = managementActions.filter(a => a.id === "mortgage" || a.id === "unmortgage");
          const btnStyle = (a: AvailableAction): React.CSSProperties => {
            const isBuild = a.id === "build_house";
            const isSell  = a.id === "sell_house";
            const isMort  = a.id === "mortgage";
            const isUnmort = a.id === "unmortgage";
            return {
              padding: "7px 10px", borderRadius: 0, fontSize: 11,
              cursor: a.disabled ? "not-allowed" : "pointer",
              opacity: a.disabled ? 0.4 : 1,
              background: isBuild  ? "rgba(74,222,128,0.08)"
                        : isSell   ? "rgba(251,191,36,0.08)"
                        : isMort   ? "rgba(239,68,68,0.08)"
                        : isUnmort ? "rgba(96,165,250,0.08)"
                        : "transparent",
              border: isBuild  ? "1px solid rgba(74,222,128,0.4)"
                    : isSell   ? "1px solid rgba(251,191,36,0.4)"
                    : isMort   ? "1px solid rgba(239,68,68,0.5)"
                    : isUnmort ? "1px solid rgba(96,165,250,0.4)"
                    : "1px solid rgba(255,255,255,0.1)",
              color: isBuild  ? "#4ade80"
                   : isSell   ? "#fbbf24"
                   : isMort   ? "#fca5a5"
                   : isUnmort ? "#93c5fd"
                   : "rgba(255,255,255,0.65)",
            };
          };
          return (
            <div style={{ border: "1px solid rgba(255,255,255,0.1)", borderRadius: 0, overflow: "hidden" }}>
              {buildSell.length > 0 && (
                <div style={{ padding: "10px 12px", borderBottom: mortgageActions.length > 0 ? "1px solid rgba(255,255,255,0.07)" : undefined }}>
                  <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 7 }}>Build / Sell</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {buildSell.map(a => (
                      <button key={a.id + JSON.stringify(a.params)}
                        onClick={() => confirmAct(`${a.label}?`, a.id, a.params ?? {})}
                        disabled={a.disabled} title={a.disabledReason}
                        style={btnStyle(a)}>{a.label}</button>
                    ))}
                  </div>
                </div>
              )}
              {mortgageActions.length > 0 && (
                <div style={{ padding: "10px 12px" }}>
                  <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 7 }}>Mortgage</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {mortgageActions.map(a => (
                      <button key={a.id + JSON.stringify(a.params)}
                        onClick={() => confirmAct(`${a.label}?`, a.id, a.params ?? {})}
                        disabled={a.disabled} title={a.disabledReason}
                        style={btnStyle(a)}>{a.label}</button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}


      </div>

      {/* ── Trade Builder Modal ── */}
      {tradeOpen && (() => {
        const opponents = gs.players.filter(p => !p.isBankrupt && p.seatIndex !== seatIndex);
        const target = tradeTarget !== null ? gs.players.find(p => p.seatIndex === tradeTarget) : null;
        const myTradeable = me ? getTradeableProperties({ properties: me.properties, houses: me.houses }, gameState as import("@/lib/game/types").GameState) : [];
        const theirTradeable = target ? getTradeableProperties({ properties: target.properties, houses: target.houses }, gameState as import("@/lib/game/types").GameState) : [];

        return (
          <div style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(0,0,0,0.75)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
            onClick={e => e.target === e.currentTarget && setTradeOpen(false)}>
            <div style={{ width: "min(96vw, 560px)", background: "#111", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 0, overflow: "hidden" }}>

              {/* Header */}
              <div style={{ padding: "14px 18px", borderBottom: "1px solid rgba(255,255,255,0.08)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontWeight: 700, fontSize: 15 }}>🤝 Propose Trade</span>
                <button onClick={() => setTradeOpen(false)} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.4)", fontSize: 18, cursor: "pointer" }}>✕</button>
              </div>

              <div style={{ padding: "14px 18px", overflowY: "auto", maxHeight: "70vh" }}>

                {/* Target picker */}
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 8 }}>Trade with</div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {opponents.map(p => (
                      <button key={p.seatIndex} onClick={() => { setTradeTarget(p.seatIndex); setTradeRequested([]); }}
                        style={{ flex: 1, padding: "8px", borderRadius: 0, cursor: "pointer", fontWeight: tradeTarget === p.seatIndex ? 700 : 400, background: tradeTarget === p.seatIndex ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.04)", border: tradeTarget === p.seatIndex ? "1px solid rgba(255,255,255,0.3)" : "1px solid rgba(255,255,255,0.08)", color: tradeTarget === p.seatIndex ? "white" : "rgba(255,255,255,0.5)" }}>
                        <div style={{ fontSize: 16, marginBottom: 2 }}>{buildPieceMap(gs.players.map(q => ({ seatIndex: q.seatIndex, isBot: q.seatIndex !== seatIndex })), humanPiece)[p.seatIndex] ?? "🎲"}</div>
                        <div style={{ fontSize: 12 }}>{p.name}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {tradeTarget !== null && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>

                    {/* You Give */}
                    <div>
                      <div style={{ fontSize: 11, color: "#f87171", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 8, fontWeight: 700 }}>You Give</div>

                      <div style={{ marginBottom: 8 }}>
                        <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginBottom: 4 }}>Cash</div>
                        <input type="number" min={0} max={me?.cash ?? 0} value={tradeCashOffer} onChange={e => setTradeCashOffer(e.target.value)}
                          placeholder="$0"
                          style={{ width: "100%", padding: "6px 8px", borderRadius: 0, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", color: "white", fontSize: 12, boxSizing: "border-box" }} />
                        {me && <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", marginTop: 2 }}>You have ${me.cash.toLocaleString()}</div>}
                      </div>

                      <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginBottom: 4 }}>Properties</div>
                      {myTradeable.length === 0
                        ? <div style={{ fontSize: 11, color: "rgba(255,255,255,0.25)", fontStyle: "italic" }}>No tradeable properties</div>
                        : myTradeable.map(pos => {
                            const sq = BOARD[pos];
                            const selected = tradeOffered.some(a => a.type === "property" && a.position === pos);
                            const isMort = me?.mortgaged.includes(pos);
                            return (
                              <button key={pos} onClick={() => toggleAsset(tradeOffered, setTradeOffered, { type: "property", position: pos })}
                                style={{ width: "100%", textAlign: "left", padding: "5px 8px", marginBottom: 4, borderRadius: 0, fontSize: 11, cursor: "pointer", background: selected ? "rgba(248,113,113,0.15)" : "rgba(255,255,255,0.04)", border: selected ? "1px solid rgba(248,113,113,0.5)" : "1px solid rgba(255,255,255,0.08)", color: selected ? "#fca5a5" : "rgba(255,255,255,0.6)" }}>
                                {sq.name}{isMort ? " ⚠MORT" : ""}
                              </button>
                            );
                          })}

                      {me && me.goojfCards > 0 && (
                        <button onClick={() => toggleAsset(tradeOffered, setTradeOffered, { type: "goojf" })}
                          style={{ width: "100%", textAlign: "left", padding: "5px 8px", marginTop: 4, borderRadius: 0, fontSize: 11, cursor: "pointer", background: tradeOffered.some(a => a.type === "goojf") ? "rgba(248,113,113,0.15)" : "rgba(255,255,255,0.04)", border: tradeOffered.some(a => a.type === "goojf") ? "1px solid rgba(248,113,113,0.5)" : "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.6)" }}>
                          🃏 Get Out of Jail Free
                        </button>
                      )}
                    </div>

                    {/* You Receive */}
                    <div>
                      <div style={{ fontSize: 11, color: "#4ade80", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 8, fontWeight: 700 }}>You Receive</div>

                      <div style={{ marginBottom: 8 }}>
                        <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginBottom: 4 }}>Cash</div>
                        <input type="number" min={0} max={target?.cash ?? 0} value={tradeCashRequest} onChange={e => setTradeCashRequest(e.target.value)}
                          placeholder="$0"
                          style={{ width: "100%", padding: "6px 8px", borderRadius: 0, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", color: "white", fontSize: 12, boxSizing: "border-box" }} />
                        {target && <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", marginTop: 2 }}>{target.name} has ${target.cash.toLocaleString()}</div>}
                      </div>

                      <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginBottom: 4 }}>Their Properties</div>
                      {theirTradeable.length === 0
                        ? <div style={{ fontSize: 11, color: "rgba(255,255,255,0.25)", fontStyle: "italic" }}>No tradeable properties</div>
                        : theirTradeable.map(pos => {
                            const sq = BOARD[pos];
                            const selected = tradeRequested.some(a => a.type === "property" && a.position === pos);
                            const isMort = target?.mortgaged.includes(pos);
                            return (
                              <button key={pos} onClick={() => toggleAsset(tradeRequested, setTradeRequested, { type: "property", position: pos })}
                                style={{ width: "100%", textAlign: "left", padding: "5px 8px", marginBottom: 4, borderRadius: 0, fontSize: 11, cursor: "pointer", background: selected ? "rgba(74,222,128,0.15)" : "rgba(255,255,255,0.04)", border: selected ? "1px solid rgba(74,222,128,0.5)" : "1px solid rgba(255,255,255,0.08)", color: selected ? "#86efac" : "rgba(255,255,255,0.6)" }}>
                                {sq.name}{isMort ? " ⚠MORT" : ""}
                              </button>
                            );
                          })}

                      {target && target.goojfCards > 0 && (
                        <button onClick={() => toggleAsset(tradeRequested, setTradeRequested, { type: "goojf" })}
                          style={{ width: "100%", textAlign: "left", padding: "5px 8px", marginTop: 4, borderRadius: 0, fontSize: 11, cursor: "pointer", background: tradeRequested.some(a => a.type === "goojf") ? "rgba(74,222,128,0.15)" : "rgba(255,255,255,0.04)", border: tradeRequested.some(a => a.type === "goojf") ? "1px solid rgba(74,222,128,0.5)" : "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.6)" }}>
                          🃏 Get Out of Jail Free
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {tradeTarget !== null && (
                  <button onClick={() => { if (window.confirm("Send this trade offer?")) buildAndSendTrade(); }}
                    style={{ width: "100%", padding: "12px", marginTop: 16, borderRadius: 0, fontWeight: 700, fontSize: 13, cursor: "pointer", background: "rgba(99,102,241,0.25)", border: "1px solid rgba(99,102,241,0.6)", color: "#a5b4fc" }}>
                    Send Offer →
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Floating Ledger Window ── */}
      {ledgerOpen && gs && (() => {
        const ledgerPlayer = ledgerSeat !== null ? gs.players.find(p => p.seatIndex === ledgerSeat) : null;
        const playerName = ledgerPlayer?.name ?? null;
        const pColor = ledgerSeat !== null ? PLAYER_COLORS[ledgerSeat % PLAYER_COLORS.length] : "white";
        const playerDays = playerName ? ledger.filter(d => d.playerName === playerName) : ledger;
        let totalDebit = 0, totalCredit = 0;
        playerDays.forEach(d => d.entries.forEach(e => {
          if (e.debit) totalDebit += e.debit;
          if (e.credit) totalCredit += e.credit;
        }));
        const net = totalCredit - totalDebit;
        const title = (
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {ledgerPlayer && <span style={{ width: 11, height: 11, borderRadius: "50%", background: pColor, display: "inline-block", flexShrink: 0 }} />}
            <span>{ledgerPlayer ? `${ledgerPlayer.name} — Ledger` : "Full Game Ledger"}</span>
            <span style={{ fontSize: 10, color: "#e07070", fontVariantNumeric: "tabular-nums", marginLeft: 8 }}>−${totalDebit.toLocaleString()}</span>
            <span style={{ fontSize: 10, color: "#7ec87e", fontVariantNumeric: "tabular-nums" }}>+${totalCredit.toLocaleString()}</span>
            <span style={{ fontSize: 10, fontWeight: 700, color: net >= 0 ? "#7ec87e" : "#e07070", fontVariantNumeric: "tabular-nums" }}>net {net >= 0 ? "+" : ""}{net.toLocaleString()}</span>
          </span>
        );
        return (
          <FloatingWindow
            key={`ledger-${ledgerSeat}`}
            title={title}
            initialX={Math.max(20, window.innerWidth / 2 - 280)}
            initialY={60}
            initialW={560}
            initialH={520}
            onClose={() => setLedgerOpen(false)}
            zIndex={500}
          >
            {/* Column headers */}
            <div style={{ display: "flex", padding: "5px 16px", borderBottom: "1px solid rgba(255,255,255,0.07)", background: "rgba(255,255,255,0.02)", position: "sticky", top: 0 }}>
              <span style={{ width: 48, fontSize: 9, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: 0.8 }}>Turn</span>
              <span style={{ flex: 1, fontSize: 9, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: 0.8 }}>Description</span>
              <span style={{ width: 76, fontSize: 9, color: "#c45b55", textTransform: "uppercase", letterSpacing: 0.8, textAlign: "right" }}>Debit</span>
              <span style={{ width: 76, fontSize: 9, color: "#6ea850", textTransform: "uppercase", letterSpacing: 0.8, textAlign: "right" }}>Credit</span>
            </div>
            {playerDays.length === 0
              ? <p style={{ fontSize: 13, color: "rgba(255,255,255,0.3)", fontStyle: "italic", margin: "40px auto", textAlign: "center" }}>No transactions yet.</p>
              : playerDays.map((day, di) => (
                <div key={di} style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "6px 16px 3px", background: "rgba(255,255,255,0.02)" }}>
                    <span style={{ fontSize: 9, fontWeight: 700, color: "var(--accent)", fontVariantNumeric: "tabular-nums", width: 48 }}>T{day.turn + 1}</span>
                    <span style={{ fontSize: 11, color: "rgba(255,255,255,0.65)", flex: 1 }}>{day.playerName}</span>
                    <span style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", fontVariantNumeric: "tabular-nums" }}>{DICE_FACE[day.d1]}{DICE_FACE[day.d2]}={day.d1 + day.d2}</span>
                  </div>
                  {day.entries.map((entry, ei) => (
                    <div key={ei} style={{ display: "flex", alignItems: "baseline", padding: "2px 16px" }}>
                      <span style={{ width: 48 }} />
                      <span style={{ flex: 1, fontSize: 11, color: "rgba(255,255,255,0.6)" }}>{entry.desc}</span>
                      <span style={{ width: 76, fontSize: 11, color: entry.debit ? "#e07070" : "transparent", fontVariantNumeric: "tabular-nums", textAlign: "right" }}>
                        {entry.debit ? `$${entry.debit.toLocaleString()}` : ""}
                      </span>
                      <span style={{ width: 76, fontSize: 11, color: entry.credit ? "#7ec87e" : "transparent", fontVariantNumeric: "tabular-nums", textAlign: "right" }}>
                        {entry.credit ? `$${entry.credit.toLocaleString()}` : ""}
                      </span>
                    </div>
                  ))}
                  {day.entries.length === 0 && <div style={{ padding: "2px 16px 5px", paddingLeft: 64, fontSize: 10, color: "rgba(255,255,255,0.18)", fontStyle: "italic" }}>—</div>}
                </div>
              ))
            }
          </FloatingWindow>
        );
      })()}

      {/* ── Floating Trade Offer Windows ── */}
      {gs && (gs.pendingTrades ?? [])
        .filter(t => t.toSeat === seatIndex && t.status === "pending" && openTradeWindows.includes(t.id))
        .map((trade, idx) => {
          const from = gs.players.find(p => p.seatIndex === trade.fromSeat);
          const fromColor = PLAYER_COLORS[trade.fromSeat % PLAYER_COLORS.length];
          const impact = tradeImpactText(trade, seatIndex, gameState as import("@/lib/game/types").GameState);

          function AssetList({ assets, label, color }: { assets: typeof trade.offered; label: string; color: string }) {
            return (
              <div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 6 }}>{label}</div>
                {assets.length === 0 && <div style={{ fontSize: 11, color: "rgba(255,255,255,0.22)", fontStyle: "italic" }}>Nothing</div>}
                {assets.map((a, i) => {
                  if (a.type === "property" && a.position !== undefined) {
                    const sq = BOARD[a.position];
                    return (
                      <button key={i} onClick={() => setSelectedSquare(a.position!)}
                        style={{ display: "block", width: "100%", textAlign: "left", padding: "4px 8px", marginBottom: 3, fontSize: 11, color, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer" }}>
                        🏠 {sq?.name ?? `Square ${a.position}`}
                        {sq?.price && <span style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginLeft: 8 }}>${sq.price}</span>}
                      </button>
                    );
                  }
                  if (a.type === "cash") return <div key={i} style={{ fontSize: 11, color, padding: "4px 8px", marginBottom: 3 }}>💵 ${a.amount?.toLocaleString()}</div>;
                  if (a.type === "goojf") return <div key={i} style={{ fontSize: 11, color, padding: "4px 8px", marginBottom: 3 }}>🃏 Get Out of Jail Free</div>;
                  return null;
                })}
              </div>
            );
          }

          return (
            <FloatingWindow
              key={trade.id}
              title={
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: fromColor, display: "inline-block" }} />
                  <span>🤝 Trade from {from?.name}</span>
                </span>
              }
              initialX={160 + idx * 30}
              initialY={100 + idx * 30}
              initialW={440}
              initialH={380}
              onClose={() => setOpenTradeWindows(s => s.filter(id => id !== trade.id))}
              zIndex={510 + idx}
            >
              <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {/* offered = what THEY give YOU */}
                  <AssetList assets={trade.offered} label="They give you" color="#4ade80" />
                  {/* requested = what THEY want FROM YOU */}
                  <AssetList assets={trade.requested} label="You give them" color="#f87171" />
                </div>

                {impact.warnings.length > 0 && (
                  <div style={{ padding: "8px 10px", background: "rgba(251,191,36,0.08)", border: "1px solid rgba(251,191,36,0.25)" }}>
                    {impact.warnings.map((w, i) => <div key={i} style={{ fontSize: 11, color: "#fbbf24" }}>{w}</div>)}
                  </div>
                )}

                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => confirmAct("Accept this trade?", "trade_accept", { tradeId: trade.id })}
                    style={{ flex: 1, padding: "10px", fontWeight: 700, fontSize: 12, cursor: "pointer", background: "rgba(74,222,128,0.2)", border: "1px solid rgba(74,222,128,0.5)", color: "#4ade80" }}>
                    Accept
                  </button>
                  <button onClick={() => confirmAct("Reject this trade?", "trade_reject", { tradeId: trade.id })}
                    style={{ flex: 1, padding: "10px", fontWeight: 600, fontSize: 12, cursor: "pointer", background: "transparent", border: "1px solid rgba(255,255,255,0.15)", color: "rgba(255,255,255,0.5)" }}>
                    Reject
                  </button>
                </div>

                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.2)", textAlign: "center" }}>
                  Click a property above to highlight it on the board
                </div>
              </div>
            </FloatingWindow>
          );
        })
      }
    </main>
  );
}


