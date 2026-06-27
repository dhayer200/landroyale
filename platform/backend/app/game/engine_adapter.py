"""
GameWrapper: step-by-step interface over the engine for WebSocket-driven multiplayer.

The engine's Game.run() is fully agent-driven (bot decides everything inline).
This adapter exposes apply_action() so human decisions arrive via WebSocket,
and run_bot_turn() to auto-play an Elizabeth turn and return the event stream.
"""

import random
import sys
import os

# Ensure the repo root is on sys.path so engine/ and bot/ are importable
_REPO_ROOT = os.path.realpath(os.path.join(os.path.dirname(__file__), "../../../.."))
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

from engine.board import SQUARE_BY_POS, SquareType
from engine.cards import Deck, CHANCE_CARDS, COMMUNITY_CHEST_CARDS, CardEffect
from engine.dice import roll_dice
from engine.rules import (
    move_player, send_to_jail, calculate_rent, collect_rent,
    buy_property as engine_buy_property,
    run_auction,
    apply_card, declare_bankruptcy, pay_income_tax,
    build_house, sell_house, mortgage_property, unmortgage_property,
    can_build_house, can_sell_house, liquidate_player,
)
from engine.state import GameState, PlayerState
from bot.elizabeth import Elizabeth

MAX_JAIL_TURNS = 3


class GameWrapper:
    """
    Action-by-action wrapper around the engine GameState.

    Each apply_action() call mutates state and returns a payload dict
    that the session broadcasts as a WebSocket event.

    A bot's full turn is handled by run_bot_turn() which returns a list
    of (event_type, payload) tuples for the session to emit in sequence.
    """

    def __init__(self, player_names: list[str], bot_seats: set[int], seed: int | None = None):
        self.players = [PlayerState(player_id=i, name=n) for i, n in enumerate(player_names)]
        self.state = GameState(players=self.players)
        self.rng = random.Random(seed)
        self.chance_deck = Deck(CHANCE_CARDS, self.rng)
        self.cc_deck = Deck(COMMUNITY_CHEST_CARDS, self.rng)
        self.bot_seats = set(bot_seats)

        self._bots: dict[int, Elizabeth] = {
            seat: Elizabeth(player_id=seat, name=player_names[seat])
            for seat in bot_seats
        }

        # Turn state
        self._rolled = False
        self._last_roll: tuple[int, int] | None = None
        self._consecutive_doubles = 0
        self._pending_action: str | None = None   # 'buy_or_auction'
        self._pending_position: int | None = None

    # ------------------------------------------------------------------ #
    # Public read-only properties
    # ------------------------------------------------------------------ #

    @property
    def current_player_index(self) -> int:
        return self.state.current_player_index

    def is_over(self) -> bool:
        return self.state.game_over

    def winner(self) -> int | None:
        return self.state.winner_id

    def is_bot_turn(self) -> bool:
        return self.state.current_player_index in self.bot_seats

    def get_state_dict(self) -> dict:
        s = self.state
        return {
            "turn_number": s.turn_number,
            "current_player": s.current_player_index,
            "phase": "acquisition",  # TODO: phase detection
            "players": [
                {
                    "player_id": p.player_id,
                    "name": p.name,
                    "cash": p.cash,
                    "position": p.position,
                    "in_jail": p.in_jail,
                    "jail_turns": p.jail_turns,
                    "properties": p.properties,
                    "mortgaged": list(p.mortgaged),
                    "is_bankrupt": p.is_bankrupt,
                    "goojf_cards": p.goojf_cards,
                }
                for p in s.players
            ],
            "is_over": s.game_over,
            "winner": s.winner_id,
            "ownership": {str(k): v for k, v in s.ownership.items()},
            "houses_in_bank": s.bank.houses,
            "hotels_in_bank": s.bank.hotels,
            "pending_action": self._pending_action,
            "pending_position": self._pending_position,
        }

    # ------------------------------------------------------------------ #
    # Human action dispatch
    # ------------------------------------------------------------------ #

    def apply_action(self, action: str, params: dict) -> dict:
        """
        Apply one human action. Returns the event payload to broadcast.
        Raises ValueError if the action is illegal.
        """
        handlers = {
            "roll_dice": self._roll_dice,
            "buy_property": self._buy_property,
            "decline_property": self._decline_property,
            "build_house": self._build_house,
            "sell_house": self._sell_house,
            "mortgage": self._mortgage,
            "unmortgage": self._unmortgage,
            "end_turn": self._end_turn,
        }
        handler = handlers.get(action)
        if handler is None:
            raise ValueError(f"Unknown action: {action}")
        return handler(params)

    def _roll_dice(self, _params: dict) -> dict:
        if self._rolled:
            raise ValueError("Already rolled this turn")
        if self._pending_action:
            raise ValueError("Resolve pending action first")

        player = self.state.current_player()

        if player.in_jail:
            return self._handle_jail_roll(player)

        roll = roll_dice(self.rng)
        self._last_roll = (roll.die1, roll.die2)
        self._rolled = True

        if roll.is_doubles:
            self._consecutive_doubles += 1
            if self._consecutive_doubles >= 3:
                logs = send_to_jail(player)
                self._end_turn_advance()
                return {"die1": roll.die1, "die2": roll.die2, "sent_to_jail": True, "log": logs}
        else:
            self._consecutive_doubles = 0

        logs = move_player(self.state, player, roll.total)
        landing = self._handle_landing(player, roll.total)

        payload = {"die1": roll.die1, "die2": roll.die2, "position": player.position, "log": logs}
        payload.update(landing)
        return payload

    def _handle_jail_roll(self, player: PlayerState) -> dict:
        roll = roll_dice(self.rng)
        self._last_roll = (roll.die1, roll.die2)
        self._rolled = True
        logs = []

        if roll.is_doubles:
            player.in_jail = False
            player.jail_turns = 0
            player.consecutive_doubles = 0
            logs += move_player(self.state, player, roll.total)
            landing = self._handle_landing(player, roll.total)
            payload = {"die1": roll.die1, "die2": roll.die2, "jail_released": True,
                       "position": player.position, "log": logs}
            payload.update(landing)
            return payload

        player.jail_turns += 1
        if player.jail_turns >= MAX_JAIL_TURNS:
            player.cash -= 50
            player.in_jail = False
            player.jail_turns = 0
            logs += move_player(self.state, player, roll.total)
            landing = self._handle_landing(player, roll.total)
            payload = {"die1": roll.die1, "die2": roll.die2, "forced_bail": True,
                       "position": player.position, "log": logs}
            payload.update(landing)
            return payload

        self._end_turn_advance()
        return {"die1": roll.die1, "die2": roll.die2, "jail_failed": True,
                "jail_turns": player.jail_turns}

    def _handle_landing(self, player: PlayerState, dice_total: int) -> dict:
        sq = SQUARE_BY_POS[player.position]

        if sq.square_type == SquareType.GO_TO_JAIL:
            logs = send_to_jail(player)
            self._end_turn_advance()
            return {"sent_to_jail": True, "log": logs}

        if sq.square_type == SquareType.TAX:
            if sq.income_tax:
                logs = pay_income_tax(self.state, player)
            else:
                player.cash -= sq.tax_amount
                logs = [f"{player.name} pays ${sq.tax_amount} tax"]
            self._check_bankruptcy(player, None)
            return {"log": logs}

        if sq.square_type == SquareType.CHANCE:
            card = self.chance_deck.draw()
            logs = apply_card(self.state, player, card, dice_total)
            if card.effect == CardEffect.GOOJF:
                self.chance_deck.take_goojf()
            self._check_bankruptcy(player, None)
            if card.effect in (CardEffect.ADVANCE_TO, CardEffect.ADVANCE_TO_NEAREST_RR,
                                CardEffect.ADVANCE_TO_NEAREST_UTIL, CardEffect.GO_BACK):
                extra = self._handle_landing(player, dice_total)
                logs += extra.get("log", [])
            return {"card": card.name, "log": logs}

        if sq.square_type == SquareType.COMMUNITY_CHEST:
            card = self.cc_deck.draw()
            logs = apply_card(self.state, player, card, dice_total)
            if card.effect == CardEffect.GOOJF:
                self.cc_deck.take_goojf()
            self._check_bankruptcy(player, None)
            if card.effect in (CardEffect.ADVANCE_TO, CardEffect.GO_BACK):
                extra = self._handle_landing(player, dice_total)
                logs += extra.get("log", [])
            return {"card": card.name, "log": logs}

        if sq.square_type in (SquareType.PROPERTY, SquareType.RAILROAD, SquareType.UTILITY):
            owner = self.state.owner_of(player.position)
            if owner is None:
                # Ask human to decide; bots decide immediately
                if player.player_id in self.bot_seats:
                    bot = self._bots[player.player_id]
                    if player.cash >= sq.price and bot.decide_buy(self.state, player.position):
                        logs = engine_buy_property(self.state, player, player.position)
                        return {"auto_bought": True, "position": player.position, "log": logs}
                    else:
                        logs = run_auction(self.state, player.position, list(self._bots.values()))
                        return {"auctioned": True, "position": player.position, "log": logs}
                else:
                    self._pending_action = "buy_or_auction"
                    self._pending_position = player.position
                    return {"pending_action": "buy_or_auction", "position": player.position,
                            "price": sq.price}
            elif owner.player_id != player.player_id:
                rent = calculate_rent(self.state, player, dice_total)
                if rent > 0:
                    if player.cash < rent:
                        liquidate_player(self.state, player)
                    if player.cash < rent:
                        logs = declare_bankruptcy(self.state, player, owner)
                        self._check_game_over()
                    else:
                        logs = collect_rent(self.state, player, owner, rent)
                    return {"rent": rent, "log": logs}

        return {}

    def _buy_property(self, _params: dict) -> dict:
        if self._pending_action != "buy_or_auction":
            raise ValueError("No property to buy")
        player = self.state.current_player()
        pos = self._pending_position
        sq = SQUARE_BY_POS[pos]
        if player.cash < sq.price:
            raise ValueError("Insufficient cash")
        logs = engine_buy_property(self.state, player, pos)
        self._pending_action = None
        self._pending_position = None
        return {"position": pos, "price": sq.price, "log": logs}

    def _decline_property(self, _params: dict) -> dict:
        if self._pending_action != "buy_or_auction":
            raise ValueError("No property to decline")
        pos = self._pending_position
        all_agents = list(self._bots.values())
        logs = run_auction(self.state, pos, all_agents)
        self._pending_action = None
        self._pending_position = None
        return {"position": pos, "log": logs}

    def _build_house(self, params: dict) -> dict:
        pos = int(params.get("position", -1))
        player = self.state.current_player()
        ok, reason = can_build_house(self.state, player, pos)
        if not ok:
            raise ValueError(reason)
        logs = build_house(self.state, player, pos)
        return {"position": pos, "log": logs}

    def _sell_house(self, params: dict) -> dict:
        pos = int(params.get("position", -1))
        player = self.state.current_player()
        ok, reason = can_sell_house(self.state, player, pos)
        if not ok:
            raise ValueError(reason)
        logs = sell_house(self.state, player, pos)
        return {"position": pos, "log": logs}

    def _mortgage(self, params: dict) -> dict:
        pos = int(params.get("position", -1))
        player = self.state.current_player()
        logs = mortgage_property(self.state, player, pos)
        return {"position": pos, "log": logs}

    def _unmortgage(self, params: dict) -> dict:
        pos = int(params.get("position", -1))
        player = self.state.current_player()
        logs = unmortgage_property(self.state, player, pos)
        return {"position": pos, "log": logs}

    def _end_turn(self, _params: dict) -> dict:
        if self._pending_action:
            raise ValueError("Resolve pending action before ending turn")
        if not self._rolled:
            raise ValueError("Must roll before ending turn")
        self._end_turn_advance()
        return {"next_player": self.state.current_player_index}

    # ------------------------------------------------------------------ #
    # Bot turn
    # ------------------------------------------------------------------ #

    def run_bot_turn(self) -> list[tuple[str, dict]]:
        """
        Run a complete bot turn. Returns list of (event_type, payload) to emit.
        Caller is responsible for checking is_bot_turn() first.
        """
        seat = self.state.current_player_index
        bot = self._bots.get(seat)
        if bot is None:
            return []

        events: list[tuple[str, dict]] = []
        player = self.state.current_player()

        # Pre-roll build
        for pos, action in bot.decide_build(self.state):
            if action == "build":
                ok, _ = can_build_house(self.state, player, pos)
                if ok:
                    logs = build_house(self.state, player, pos)
                    events.append(("build_house", {"position": pos, "log": logs}))
            elif action == "sell":
                ok, _ = can_sell_house(self.state, player, pos)
                if ok:
                    logs = sell_house(self.state, player, pos)
                    events.append(("sell_house", {"position": pos, "log": logs}))

        # Jail handling
        if player.in_jail:
            decision = bot.decide_jail(self.state)
            if decision == "pay":
                player.cash -= 50
                player.in_jail = False
                player.jail_turns = 0
                events.append(("jail_exit", {"method": "pay", "log": [f"{player.name} pays $50 bail"]}))
            elif decision == "goojf" and player.goojf_cards > 0:
                player.goojf_cards -= 1
                player.in_jail = False
                player.jail_turns = 0
                events.append(("jail_exit", {"method": "goojf", "log": [f"{player.name} uses GOOJF card"]}))
            else:
                roll = roll_dice(self.rng)
                if roll.is_doubles:
                    player.in_jail = False
                    player.jail_turns = 0
                    player.consecutive_doubles = 0
                    logs = move_player(self.state, player, roll.total)
                    landing = self._handle_landing(player, roll.total)
                    logs += landing.get("log", [])
                    events.append(("roll_dice", {"die1": roll.die1, "die2": roll.die2,
                                                  "jail_released": True, "position": player.position,
                                                  "log": logs}))
                    events.extend(self._flush_auto_events())
                else:
                    player.jail_turns += 1
                    if player.jail_turns >= MAX_JAIL_TURNS:
                        player.cash -= 50
                        player.in_jail = False
                        player.jail_turns = 0
                        logs = move_player(self.state, player, roll.total)
                        landing = self._handle_landing(player, roll.total)
                        logs += landing.get("log", [])
                        events.append(("roll_dice", {"die1": roll.die1, "die2": roll.die2,
                                                      "forced_bail": True, "position": player.position,
                                                      "log": logs}))
                        events.extend(self._flush_auto_events())
                    else:
                        events.append(("roll_dice", {"die1": roll.die1, "die2": roll.die2,
                                                      "jail_failed": True, "jail_turns": player.jail_turns}))
                        self._end_turn_advance()
                        return events

            if self.state.game_over:
                return events

        else:
            # Normal roll
            roll = roll_dice(self.rng)
            self._last_roll = (roll.die1, roll.die2)

            if roll.is_doubles:
                self._consecutive_doubles += 1
                if self._consecutive_doubles >= 3:
                    logs = send_to_jail(player)
                    events.append(("roll_dice", {"die1": roll.die1, "die2": roll.die2,
                                                  "sent_to_jail": True, "log": logs}))
                    self._end_turn_advance()
                    return events
            else:
                self._consecutive_doubles = 0

            logs = move_player(self.state, player, roll.total)
            landing = self._handle_landing(player, roll.total)
            logs += landing.get("log", [])

            payload = {"die1": roll.die1, "die2": roll.die2,
                       "position": player.position, "log": logs}
            payload.update({k: v for k, v in landing.items() if k != "log"})
            events.append(("roll_dice", payload))
            events.extend(self._flush_auto_events())

            if self.state.game_over:
                return events

            # Extra roll on doubles
            if roll.is_doubles and not player.in_jail:
                extra = self.run_bot_turn()
                return events + extra

        # Post-move build
        for pos, action in bot.decide_build(self.state):
            if action == "build":
                ok, _ = can_build_house(self.state, player, pos)
                if ok:
                    logs = build_house(self.state, player, pos)
                    events.append(("build_house", {"position": pos, "log": logs}))
            elif action == "sell":
                ok, _ = can_sell_house(self.state, player, pos)
                if ok:
                    logs = sell_house(self.state, player, pos)
                    events.append(("sell_house", {"position": pos, "log": logs}))

        self._end_turn_advance()
        events.append(("end_turn", {"next_player": self.state.current_player_index}))
        return events

    # ------------------------------------------------------------------ #
    # Internal helpers
    # ------------------------------------------------------------------ #

    def _flush_auto_events(self) -> list[tuple[str, dict]]:
        """Drain any automatic events queued during landing (currently unused — reserved)."""
        return []

    def _end_turn_advance(self) -> None:
        self._rolled = False
        self._last_roll = None
        self._consecutive_doubles = 0
        self._pending_action = None
        self._pending_position = None
        self.state.next_player()

    def _check_bankruptcy(self, player: PlayerState, creditor) -> None:
        if player.cash < 0:
            declare_bankruptcy(self.state, player, creditor)
            self._check_game_over()

    def _check_game_over(self) -> None:
        active = self.state.active_players()
        if len(active) == 1:
            self.state.game_over = True
            self.state.winner_id = active[0].player_id
