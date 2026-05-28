"""Random bot — buys cheaply, random decisions everywhere."""
import random
from engine.game import Agent
from engine.state import GameState
from engine.board import SQUARE_BY_POS


class RandomBot(Agent):
    def __init__(self, player_id: int, name: str = "Random"):
        super().__init__(player_id)
        self.name = name
        self.rng = random.Random()

    def decide_buy(self, state: GameState, position: int) -> bool:
        sq = SQUARE_BY_POS[position]
        player = next(p for p in state.players if p.player_id == self.player_id)
        return player.cash >= sq.price and sq.price <= 200

    def auction_bid(self, state: GameState, position: int, current_high: int) -> int:
        player = next(p for p in state.players if p.player_id == self.player_id)
        sq = SQUARE_BY_POS[position]
        max_bid = min(sq.price, player.cash // 2)
        if current_high >= max_bid:
            return 0
        return self.rng.randint(current_high + 1, max(current_high + 1, max_bid))

    def decide_jail(self, state: GameState) -> str:
        player = next(p for p in state.players if p.player_id == self.player_id)
        if player.goojf_cards > 0 and self.rng.random() < 0.5:
            return 'goojf'
        if player.cash >= 50 and self.rng.random() < 0.3:
            return 'pay'
        return 'roll'

    def decide_build(self, state: GameState) -> list[tuple[int, str]]:
        return []  # random bot doesn't build strategically

    def decide_mortgage(self, state: GameState, amount_needed: int) -> list[int]:
        player = next(p for p in state.players if p.player_id == self.player_id)
        result, raised = [], 0
        for pos in player.properties:
            if pos in player.mortgaged or player.properties[pos] > 0:
                continue
            sq = SQUARE_BY_POS[pos]
            result.append(pos)
            raised += sq.mortgage_value
            if raised >= amount_needed:
                break
        return result

    def propose_trades(self, state: GameState) -> list[dict]:
        return []

    def evaluate_trade(self, state: GameState, offer: dict) -> bool:
        return self.rng.random() < 0.3  # accept 30% of trades randomly
