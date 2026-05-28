"""Conservative bot — prioritizes liquidity, builds slowly, avoids debt."""
from engine.game import Agent
from engine.state import GameState
from engine.board import SQUARE_BY_POS, SquareType, COLOR_GROUP_POSITIONS
from engine.rules import can_build_house
from monopoly_math.stopping import bankruptcy_risk
from monopoly_math.markov import landing_prob_by_position

CASH_RESERVE = 400  # always keep at least this much


class ConservativeBot(Agent):
    def __init__(self, player_id: int, name: str = "Conservative"):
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
        # Only buy if cash stays above reserve after purchase
        return player.cash - sq.price >= CASH_RESERVE

    def auction_bid(self, state: GameState, position: int, current_high: int) -> int:
        player = self._player(state)
        sq = SQUARE_BY_POS[position]
        # Only bid up to 80% of face value, never go below reserve
        ceiling = min(int(sq.price * 0.80), player.cash - CASH_RESERVE)
        if current_high >= ceiling:
            return 0
        return current_high + 10

    def decide_jail(self, state: GameState) -> str:
        player = self._player(state)
        # Conservative: happy to stay in jail (avoids rent)
        if player.jail_turns >= 2:
            if player.goojf_cards > 0:
                return 'goojf'
            return 'pay' if player.cash >= 50 + CASH_RESERVE else 'roll'
        return 'roll'

    def decide_build(self, state: GameState) -> list[tuple[int, str]]:
        player = self._player(state)
        actions = []
        probs = self._lp()
        risk = bankruptcy_risk(player, state, probs)
        if risk > 0.05:
            return []  # too risky

        for pos in player.properties:
            sq = SQUARE_BY_POS[pos]
            if sq.square_type != SquareType.PROPERTY or sq.color_group is None:
                continue
            gpos = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
            if not all(p in player.properties for p in gpos):
                continue
            current = player.properties.get(pos, 0)
            if current >= 3:
                continue  # conservative: max 3 houses
            ok, _ = can_build_house(state, player, pos)
            if ok and player.cash - sq.house_cost >= CASH_RESERVE:
                actions.append((pos, 'build'))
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
        return []

    def evaluate_trade(self, state: GameState, offer: dict) -> bool:
        player = self._player(state)
        recv_cash = offer.get('give_cash', 0)
        give_cash = offer.get('recv_cash', 0)
        # Only accept trades that net us cash
        return recv_cash > give_cash and player.cash + recv_cash - give_cash >= CASH_RESERVE
