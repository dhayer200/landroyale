export type TurnPhase = "pre_roll" | "pending_buy" | "post_roll" | "pending_jail" | "auction" | "pending_payment";

export interface AuctionState {
  position: number;        // property being auctioned
  highBid: number;         // current highest bid (0 = no bids yet)
  highBidder: number | null;
  passed: number[];        // seats who have passed (out of auction)
  activeSeat: number;      // whose turn it is to bid or pass
  bidOrder: number[];      // clockwise order starting after the decliner
}
export type GamePhase = "acquisition" | "development" | "endgame" | "over";

export interface AvailableAction {
  id: string;
  label: string;
  params?: Record<string, unknown>;
  style: "primary" | "secondary" | "danger";
  disabled?: boolean;
  disabledReason?: string;
}

export interface PlayerState {
  seatIndex: number;
  name: string;
  cash: number;
  position: number;
  inJail: boolean;
  jailTurns: number;
  properties: number[];
  houses: Record<number, number>; // position → count (5 = hotel)
  mortgaged: number[];
  purchasePrices: Record<number, number>; // position → price paid
  isBankrupt: boolean;
  goojfCards: number;
  consecutiveDoubles: number;
}

export type TradeAssetType = "cash" | "property" | "goojf";

export interface TradeAsset {
  type: TradeAssetType;
  amount?: number;   // cash
  position?: number; // property
}

export type TradeStatus = "pending" | "accepted" | "rejected" | "cancelled";

export interface TradeOffer {
  id: string;
  fromSeat: number;
  toSeat: number;
  offered: TradeAsset[];   // what fromSeat gives
  requested: TradeAsset[]; // what fromSeat wants (receives)
  status: TradeStatus;
  createdAt: number;
  botReason?: string;      // explanation when bot responds
}

export interface GameState {
  gameId: string;
  turnNumber: number;
  currentSeat: number;
  turnOrder: number[];
  turnPhase: TurnPhase;
  gamePhase: GamePhase;
  players: PlayerState[];
  ownership: Record<number, number>; // position → seatIndex
  housesInBank: number;
  hotelsInBank: number;
  lastRoll: [number, number] | null;
  chanceIndex: number;
  communityChestIndex: number;
  isOver: boolean;
  winnerSeat: number | null;
  pendingTrades: TradeOffer[];
  auction?: AuctionState;
  pendingPayment?: { amount: number; toSeat: number | null }; // amount owed + who gets it
  /** ffa | 1v1 | 2v2 */
  format?: "ffa" | "1v1" | "2v2";
  /** seat index → team id (0 or 1) for 2v2 */
  teamBySeat?: Record<number, number>;
  /** Active house rules for this game (snapshot). */
  rules?: import("../rulePresets").GameRules;
  /** Free Parking jackpot pool when freeParkingJackpot rule is on. */
  freeParkingPool?: number;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  state: GameState;
  events: GameEvent[];
}

export interface GameEvent {
  type: string;
  seq: number;
  seatIndex: number | null;
  log: string[];
  availableActions: AvailableAction[];
  [key: string]: unknown;
}
