export interface PlayerState {
  player_id: number;
  name: string;
  cash: number;
  position: number;
  in_jail: boolean;
  jail_turns: number;
  properties: Record<number, number>; // position -> house count (5 = hotel)
  mortgaged: number[];
  is_bankrupt: boolean;
  goojf_cards: number;
}

export interface GameState {
  turn_number: number;
  current_player: number;
  phase: string; // "acquisition" | "development" | "endgame"
  players: PlayerState[];
  is_over: boolean;
  winner: number | null;
  // Board ownership: position -> player_id
  ownership: Record<number, number>;
  // Bank supply
  houses_in_bank: number;
  hotels_in_bank: number;
  // Current action context
  pending_action: string | null; // "buy_or_auction" | "auction" | "trade" | null
  pending_position: number | null;
}

export interface GameEvent {
  type: string;
  seq: number;
  player_id: number | null;
  [key: string]: unknown;
}

export interface TradeOffer {
  id: string;
  from_seat: number;
  to_seat: number;
  give_cash: number;
  give_properties: number[];
  receive_cash: number;
  receive_properties: number[];
}
