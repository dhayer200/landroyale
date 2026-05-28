from dataclasses import dataclass, field
from typing import Optional
from engine.board import BankSupply


@dataclass
class PlayerState:
    player_id: int
    name: str
    cash: int = 1500
    position: int = 0
    in_jail: bool = False
    jail_turns: int = 0          # turns spent in jail so far
    consecutive_doubles: int = 0
    is_bankrupt: bool = False
    goojf_cards: int = 0         # Get Out of Jail Free cards held

    # Property ownership: position -> houses (0=unimproved, 5=hotel)
    properties: dict[int, int] = field(default_factory=dict)
    mortgaged: set[int] = field(default_factory=set)

    def net_worth(self, board_squares) -> int:
        total = self.cash
        for pos, houses in self.properties.items():
            sq = board_squares[pos]
            if pos in self.mortgaged:
                total += sq.mortgage_value
            else:
                total += sq.mortgage_value * 2  # face value = 2× mortgage
                if houses > 0 and sq.house_cost > 0:
                    if houses == 5:  # hotel
                        total += sq.house_cost * 4  # 4 houses worth of investment
                    else:
                        total += sq.house_cost * houses
        return total

    def owns_monopoly(self, color_group, group_positions: list[int]) -> bool:
        return all(p in self.properties for p in group_positions)

    def railroad_count(self, rr_positions: list[int]) -> int:
        return sum(1 for p in rr_positions if p in self.properties)

    def utility_count(self, util_positions: list[int]) -> int:
        return sum(1 for p in util_positions if p in self.properties)


@dataclass
class GameState:
    players: list[PlayerState]
    bank: BankSupply = field(default_factory=BankSupply)
    current_player_index: int = 0
    turn_number: int = 0
    game_over: bool = False
    winner_id: Optional[int] = None

    # Property ownership index: position -> player_id (or None)
    ownership: dict[int, Optional[int]] = field(default_factory=dict)

    def current_player(self) -> PlayerState:
        return self.players[self.current_player_index]

    def active_players(self) -> list[PlayerState]:
        return [p for p in self.players if not p.is_bankrupt]

    def owner_of(self, position: int) -> Optional[PlayerState]:
        pid = self.ownership.get(position)
        if pid is None:
            return None
        return next((p for p in self.players if p.player_id == pid), None)

    def next_player(self) -> None:
        n = len(self.players)
        self.current_player_index = (self.current_player_index + 1) % n
        while self.players[self.current_player_index].is_bankrupt:
            self.current_player_index = (self.current_player_index + 1) % n
        self.turn_number += 1

    def houses_on_board(self) -> int:
        total = 0
        for p in self.players:
            for pos, houses in p.properties.items():
                if houses < 5:
                    total += houses
        return total

    def hotels_on_board(self) -> int:
        total = 0
        for p in self.players:
            for pos, houses in p.properties.items():
                if houses == 5:
                    total += 1
        return total
