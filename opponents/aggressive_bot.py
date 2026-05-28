"""Aggressive bot — completes monopolies at any cost, builds maximally, trades hard."""
from engine.game import Agent
from engine.state import GameState
from engine.board import SQUARE_BY_POS, SquareType, COLOR_GROUP_POSITIONS
from engine.rules import can_build_house
from monopoly_math.markov import landing_prob_by_position


class AggressiveBot(Agent):
    def __init__(self, player_id: int, name: str = "Aggressive"):
        super().__init__(player_id)
        self.name = name
        self._probs: dict[int, float] | None = None

    def _lp(self) -> dict[int, float]:
        if self._probs is None:
            self._probs = landing_prob_by_position()
        return self._probs

    def _player(self, state: GameState):
        return next(p for p in state.players if p.player_id == self.player_id)

    def decide_buy(self, state: GameState, position: int) -> bool:
        player = self._player(state)
        sq = SQUARE_BY_POS[position]
        return player.cash >= sq.price  # buy everything affordable

    def auction_bid(self, state: GameState, position: int, current_high: int) -> int:
        player = self._player(state)
        sq = SQUARE_BY_POS[position]
        # Bid up to 130% of face value, check if completing monopoly
        ceiling = min(int(sq.price * 1.30), player.cash - 50)
        if current_high >= ceiling:
            return 0
        return current_high + 10

    def decide_jail(self, state: GameState) -> str:
        player = self._player(state)
        # Always get out immediately
        if player.goojf_cards > 0:
            return 'goojf'
        if player.cash >= 50:
            return 'pay'
        return 'roll'

    def decide_build(self, state: GameState) -> list[tuple[int, str]]:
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
                actions.append((pos, 'build'))  # build whenever possible
        return actions

    def decide_mortgage(self, state: GameState, amount_needed: int) -> list[int]:
        player = self._player(state)
        candidates = sorted(
            [(pos, SQUARE_BY_POS[pos].mortgage_value) for pos in player.properties
             if pos not in player.mortgaged and player.properties[pos] == 0],
            key=lambda x: x[1]
        )
        result, raised = [], 0
        for pos, mv in candidates:
            result.append(pos)
            raised += mv
            if raised >= amount_needed:
                break
        return result

    def propose_trades(self, state: GameState) -> list[dict]:
        player = self._player(state)
        trades = []
        # Aggressive: offer any trade that completes OUR monopoly
        for group, gpos in COLOR_GROUP_POSITIONS.items():
            mine = [p for p in gpos if p in player.properties]
            missing = [p for p in gpos if p not in player.properties]
            if not missing or len(mine) == 0:
                continue
            for other in state.active_players():
                if other.player_id == player.player_id:
                    continue
                for needed in missing:
                    if needed in other.properties:
                        # Offer cash for the property
                        sq = SQUARE_BY_POS[needed]
                        offer = {
                            'from': player.player_id,
                            'to': other.player_id,
                            'give_props': [],
                            'recv_props': [needed],
                            'give_cash': int(sq.price * 1.2),
                            'recv_cash': 0,
                            'give_goojf': 0,
                            'recv_goojf': 0,
                        }
                        if player.cash >= offer['give_cash']:
                            trades.append(offer)
        return trades[:1]

    def evaluate_trade(self, state: GameState, offer: dict) -> bool:
        recv_props = offer.get('give_props', [])
        give_props = offer.get('recv_props', [])
        # Accept any trade that gives us more face value
        recv_val = sum(SQUARE_BY_POS[p].price for p in recv_props) + offer.get('give_cash', 0)
        give_val = sum(SQUARE_BY_POS[p].price for p in give_props) + offer.get('recv_cash', 0)
        return recv_val >= give_val * 0.9
