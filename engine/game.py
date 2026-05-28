"""
Full Monopoly game loop.
Separates pure state transitions from agent decision-making.
"""
import random
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional

from engine.board import SQUARE_BY_POS, SquareType
from engine.cards import Deck, CHANCE_CARDS, COMMUNITY_CHEST_CARDS, CardEffect
from engine.dice import roll_dice
from engine.rules import (
    move_player, send_to_jail, calculate_rent, collect_rent,
    buy_property, run_auction, apply_card, declare_bankruptcy,
    pay_income_tax, build_house, sell_house, mortgage_property,
    can_build_house
)
from engine.state import GameState, PlayerState


MAX_JAIL_TURNS = 3


class Agent(ABC):
    def __init__(self, player_id: int):
        self.player_id = player_id

    @abstractmethod
    def decide_buy(self, state: GameState, position: int) -> bool:
        """True = buy at face value; False = go to auction."""

    @abstractmethod
    def auction_bid(self, state: GameState, position: int, current_high: int) -> int:
        """Return bid amount. <= current_high means pass."""

    @abstractmethod
    def decide_jail(self, state: GameState) -> str:
        """Return 'pay', 'goojf', or 'roll'."""

    @abstractmethod
    def decide_build(self, state: GameState) -> list[tuple[int, str]]:
        """Return [(position, 'build'|'sell'), ...] actions for this turn."""

    @abstractmethod
    def decide_mortgage(self, state: GameState, amount_needed: int) -> list[int]:
        """Return property positions to mortgage to raise amount_needed."""

    @abstractmethod
    def propose_trades(self, state: GameState) -> list[dict]:
        """Return trade offers to make this turn."""

    def evaluate_trade(self, state: GameState, offer: dict) -> bool:
        """Evaluate an incoming trade offer. Default: reject all."""
        return False


@dataclass
class GameConfig:
    max_turns: int = 500
    rng_seed: Optional[int] = None
    verbose: bool = False


class Game:
    def __init__(self, players: list[PlayerState], agents: list[Agent], config: GameConfig | None = None):
        assert len(players) == len(agents)
        self.config = config or GameConfig()
        self.rng = random.Random(self.config.rng_seed)
        self.state = GameState(players=players)
        self.agents = agents
        self.agent_map: dict[int, Agent] = {a.player_id: a for a in agents}
        self.chance_deck = Deck(CHANCE_CARDS, self.rng)
        self.cc_deck = Deck(COMMUNITY_CHEST_CARDS, self.rng)
        self.event_log: list[str] = []

    def log(self, events: list[str]) -> None:
        self.event_log.extend(events)
        if self.config.verbose:
            for e in events:
                print(f"  {e}")

    def run(self) -> Optional[int]:
        total_turns = self.config.max_turns * len(self.state.players)
        while not self.state.game_over and self.state.turn_number < total_turns:
            self._play_turn()
            active = self.state.active_players()
            if len(active) == 1:
                self.state.game_over = True
                self.state.winner_id = active[0].player_id
                self.log([f"=== {active[0].name} wins! ==="])
        if not self.state.game_over:
            active = self.state.active_players()
            if active:
                winner = max(active, key=lambda p: p.net_worth(SQUARE_BY_POS))
                self.state.winner_id = winner.player_id
                self.log([f"=== Timeout: {winner.name} wins by net worth ==="])
        return self.state.winner_id

    def _play_turn(self) -> None:
        state = self.state
        player = state.current_player()
        agent = self.agent_map[player.player_id]

        if self.config.verbose:
            print(f"\n--- {player.name} (pos={player.position}, cash=${player.cash}) ---")

        # Pre-roll trades
        for offer in agent.propose_trades(state):
            self._process_trade(offer)

        # Pre-roll build
        for pos, action in agent.decide_build(state):
            if action == 'build':
                self.log(build_house(state, player, pos))
            elif action == 'sell':
                self.log(sell_house(state, player, pos))

        # Jail
        if player.in_jail:
            released = self._handle_jail(player, agent)
            if not released:
                state.next_player()
                return

        # Roll
        roll = roll_dice(self.rng)
        self.log([f"{player.name} rolls {roll.die1}+{roll.die2}={roll.total}{'  DOUBLES' if roll.is_doubles else ''}"])

        if roll.is_doubles:
            player.consecutive_doubles += 1
            if player.consecutive_doubles >= 3:
                self.log(send_to_jail(player))
                state.next_player()
                return
        else:
            player.consecutive_doubles = 0

        self.log(move_player(state, player, roll.total))
        self._handle_landing(player, agent, roll.total)

        if player.is_bankrupt:
            state.next_player()
            return

        # Post-move build
        for pos, action in agent.decide_build(state):
            if action == 'build':
                self.log(build_house(state, player, pos))
            elif action == 'sell':
                self.log(sell_house(state, player, pos))

        if roll.is_doubles and not player.in_jail:
            self._extra_roll(player, agent)
        else:
            state.next_player()

    def _extra_roll(self, player: PlayerState, agent: Agent) -> None:
        state = self.state
        roll = roll_dice(self.rng)
        self.log([f"{player.name} re-rolls: {roll.die1}+{roll.die2}={roll.total}{'  DOUBLES' if roll.is_doubles else ''}"])

        if roll.is_doubles:
            player.consecutive_doubles += 1
            if player.consecutive_doubles >= 3:
                self.log(send_to_jail(player))
                state.next_player()
                return
        else:
            player.consecutive_doubles = 0

        self.log(move_player(state, player, roll.total))
        self._handle_landing(player, agent, roll.total)

        if not player.is_bankrupt and roll.is_doubles and not player.in_jail:
            self._extra_roll(player, agent)
        else:
            state.next_player()

    def _handle_jail(self, player: PlayerState, agent: Agent) -> bool:
        """Handle jail turn. Returns True if player was released."""
        decision = agent.decide_jail(self.state)

        if decision == 'pay':
            player.cash -= 50
            player.in_jail = False
            player.jail_turns = 0
            self.log([f"{player.name} pays $50 bail"])
            return True

        if decision == 'goojf' and player.goojf_cards > 0:
            player.goojf_cards -= 1
            player.in_jail = False
            player.jail_turns = 0
            self.log([f"{player.name} uses GOOJF card"])
            return True

        # Roll for doubles
        roll = roll_dice(self.rng)
        self.log([f"{player.name} (jail) rolls {roll.die1}+{roll.die2}"])
        if roll.is_doubles:
            player.in_jail = False
            player.jail_turns = 0
            player.consecutive_doubles = 0
            self.log([f"{player.name} rolls doubles — released from jail"])
            self.log(move_player(self.state, player, roll.total))
            self._handle_landing(player, agent, roll.total)
            return True

        player.jail_turns += 1
        if player.jail_turns >= MAX_JAIL_TURNS:
            player.cash -= 50
            player.in_jail = False
            player.jail_turns = 0
            self.log([f"{player.name} forced bail after {MAX_JAIL_TURNS} turns"])
            self.log(move_player(self.state, player, roll.total))
            self._handle_landing(player, agent, roll.total)
            return True

        self.log([f"{player.name} stays in jail (turn {player.jail_turns}/{MAX_JAIL_TURNS})"])
        return False

    def _handle_landing(self, player: PlayerState, agent: Agent, dice_total: int) -> None:
        state = self.state
        sq = SQUARE_BY_POS[player.position]

        if sq.square_type == SquareType.GO_TO_JAIL:
            self.log(send_to_jail(player))
            return

        if sq.square_type == SquareType.TAX:
            if sq.income_tax:
                self.log(pay_income_tax(state, player))
            else:
                player.cash -= sq.tax_amount
                self.log([f"{player.name} pays Luxury Tax ${sq.tax_amount}"])
            self._check_bankruptcy(player, None)
            return

        if sq.square_type == SquareType.CHANCE:
            card = self.chance_deck.draw()
            self.log(apply_card(state, player, card, dice_total))
            if card.effect == CardEffect.GOOJF:
                self.chance_deck.take_goojf()
            self._check_bankruptcy(player, None)
            # Re-handle landing if card moved player
            if card.effect in (CardEffect.ADVANCE_TO, CardEffect.ADVANCE_TO_NEAREST_RR,
                               CardEffect.ADVANCE_TO_NEAREST_UTIL, CardEffect.GO_BACK):
                self._handle_landing(player, agent, dice_total)
            return

        if sq.square_type == SquareType.COMMUNITY_CHEST:
            card = self.cc_deck.draw()
            self.log(apply_card(state, player, card, dice_total))
            if card.effect == CardEffect.GOOJF:
                self.cc_deck.take_goojf()
            self._check_bankruptcy(player, None)
            if card.effect in (CardEffect.ADVANCE_TO, CardEffect.GO_BACK):
                self._handle_landing(player, agent, dice_total)
            return

        if sq.square_type in (SquareType.PROPERTY, SquareType.RAILROAD, SquareType.UTILITY):
            owner = state.owner_of(player.position)
            if owner is None:
                # Offer to buy
                if player.cash >= sq.price and agent.decide_buy(state, player.position):
                    self.log(buy_property(state, player, player.position))
                else:
                    self.log(run_auction(state, player.position, self.agents))
            elif owner.player_id != player.player_id:
                rent = calculate_rent(state, player, dice_total)
                if rent > 0:
                    if player.cash < rent:
                        needed = rent - player.cash
                        for pos in agent.decide_mortgage(state, needed):
                            self.log(mortgage_property(state, player, pos))
                    if player.cash < rent:
                        self.log(declare_bankruptcy(state, player, owner))
                    else:
                        self.log(collect_rent(state, player, owner, rent))

    def _check_bankruptcy(self, player: PlayerState, creditor: Optional[PlayerState]) -> None:
        if player.cash < 0:
            self.log(declare_bankruptcy(self.state, player, creditor))

    def _process_trade(self, offer: dict) -> None:
        """Process a trade offer between two players."""
        giver_id = offer.get('from')
        receiver_id = offer.get('to')
        if giver_id is None or receiver_id is None:
            return

        giver = next((p for p in self.state.players if p.player_id == giver_id), None)
        receiver = next((p for p in self.state.players if p.player_id == receiver_id), None)
        receiver_agent = self.agent_map.get(receiver_id)

        if not giver or not receiver or not receiver_agent:
            return
        if not receiver_agent.evaluate_trade(self.state, offer):
            return

        # Execute trade
        give_cash = offer.get('give_cash', 0)
        recv_cash = offer.get('recv_cash', 0)
        give_props = offer.get('give_props', [])
        recv_props = offer.get('recv_props', [])
        give_goojf = offer.get('give_goojf', 0)
        recv_goojf = offer.get('recv_goojf', 0)

        giver.cash -= give_cash
        giver.cash += recv_cash
        receiver.cash += give_cash
        receiver.cash -= recv_cash

        for pos in give_props:
            if pos in giver.properties:
                del giver.properties[pos]
                if pos in giver.mortgaged:
                    giver.mortgaged.discard(pos)
                    receiver.mortgaged.add(pos)
                    receiver.cash -= int(SQUARE_BY_POS[pos].mortgage_value * 0.10)
                receiver.properties[pos] = 0
                self.state.ownership[pos] = receiver_id

        for pos in recv_props:
            if pos in receiver.properties:
                del receiver.properties[pos]
                if pos in receiver.mortgaged:
                    receiver.mortgaged.discard(pos)
                    giver.mortgaged.add(pos)
                    giver.cash -= int(SQUARE_BY_POS[pos].mortgage_value * 0.10)
                giver.properties[pos] = 0
                self.state.ownership[pos] = giver_id

        giver.goojf_cards -= give_goojf
        receiver.goojf_cards += give_goojf
        receiver.goojf_cards -= recv_goojf
        giver.goojf_cards += recv_goojf

        self.log([f"Trade executed: {giver.name} ↔ {receiver.name}"])


def create_game(
    names: list[str],
    agent_factory,
    config: GameConfig | None = None,
) -> 'Game':
    players = [PlayerState(player_id=i, name=name) for i, name in enumerate(names)]
    agents = [agent_factory(i, name) for i, name in enumerate(names)]
    return Game(players, agents, config)
