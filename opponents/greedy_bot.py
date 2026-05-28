"""Greedy bot — maximizes immediate EV per decision, no lookahead."""
from engine.game import Agent
from engine.state import GameState
from engine.board import SQUARE_BY_POS, SquareType, railroad_rent, RAILROAD_POSITIONS
from monopoly_math.markov import landing_prob_by_position


class GreedyBot(Agent):
    def __init__(self, player_id: int, name: str = "Greedy"):
        super().__init__(player_id)
        self.name = name
        self._probs: dict[int, float] | None = None

    def _landing_probs(self) -> dict[int, float]:
        if self._probs is None:
            self._probs = landing_prob_by_position()
        return self._probs

    def _player(self, state: GameState):
        return next(p for p in state.players if p.player_id == self.player_id)

    def _expected_rent(self, position: int, state: GameState) -> float:
        sq = SQUARE_BY_POS[position]
        prob = self._landing_probs().get(position, 0)
        n_opp = len(state.active_players()) - 1
        visits = prob * n_opp

        if sq.square_type == SquareType.PROPERTY and sq.rents:
            player = self._player(state)
            houses = player.properties.get(position, 0)
            return visits * sq.rents[houses]
        if sq.square_type == SquareType.RAILROAD:
            player = self._player(state)
            count = player.railroad_count(RAILROAD_POSITIONS)
            return visits * railroad_rent(count)
        return 0

    def decide_buy(self, state: GameState, position: int) -> bool:
        player = self._player(state)
        sq = SQUARE_BY_POS[position]
        if player.cash < sq.price:
            return False
        ev = self._expected_rent(position, state)
        # Buy if expected income recoups price within 30 turns
        return ev * 30 >= sq.price

    def auction_bid(self, state: GameState, position: int, current_high: int) -> int:
        player = self._player(state)
        sq = SQUARE_BY_POS[position]
        ev = self._expected_rent(position, state)
        ceiling = int(min(ev * 30, player.cash * 0.6))
        if current_high >= ceiling:
            return 0
        return current_high + 10

    def decide_jail(self, state: GameState) -> str:
        player = self._player(state)
        if player.cash >= 50:
            return 'pay'
        if player.goojf_cards > 0:
            return 'goojf'
        return 'roll'

    def decide_build(self, state: GameState) -> list[tuple[int, str]]:
        from engine.board import COLOR_GROUP_POSITIONS
        from engine.rules import can_build_house
        player = self._player(state)
        actions = []
        for pos in player.properties:
            sq = SQUARE_BY_POS[pos]
            if sq.square_type != SquareType.PROPERTY or sq.color_group is None:
                continue
            gpos = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
            if not all(p in player.properties for p in gpos):
                continue
            ok, _ = can_build_house(state, player, pos)
            if ok:
                actions.append((pos, 'build'))
        return actions

    def decide_mortgage(self, state: GameState, amount_needed: int) -> list[int]:
        player = self._player(state)
        probs = self._landing_probs()
        candidates = sorted(
            [(pos, probs.get(pos, 0)) for pos in player.properties
             if pos not in player.mortgaged and player.properties[pos] == 0],
            key=lambda x: x[1]  # mortgage lowest prob first
        )
        result, raised = [], 0
        for pos, _ in candidates:
            result.append(pos)
            raised += SQUARE_BY_POS[pos].mortgage_value
            if raised >= amount_needed:
                break
        return result

    def propose_trades(self, state: GameState) -> list[dict]:
        return []

    def evaluate_trade(self, state: GameState, offer: dict) -> bool:
        give = sum(SQUARE_BY_POS[p].price for p in offer.get('give_props', []))
        recv = sum(SQUARE_BY_POS[p].price for p in offer.get('recv_props', []))
        give += offer.get('give_cash', 0)
        recv += offer.get('recv_cash', 0)
        return recv >= give  # simple: accept if face value is equal or better
