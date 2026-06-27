#!/usr/bin/env python3
"""
CLI game: Human vs. Elizabeth.

Runs an interactive text-based Monopoly game. On each decision point,
the human player sees their options and can choose. Elizabeth plays optimally.

Usage:
    python3 play.py
    python3 play.py --players 4    # human + 3 Elizabeths
    python3 play.py --seed 42
"""
import argparse
import sys

from engine.board import SQUARE_BY_POS, COLOR_GROUP_POSITIONS, SquareType
from engine.state import PlayerState, GameState
from engine.game import Agent, GameConfig, Game
from engine.rules import (
    buy_property, run_auction, calculate_rent, collect_rent,
    build_house, sell_house, mortgage_property, unmortgage_property,
    can_build_house, send_to_jail
)
from bot.elizabeth import Elizabeth
from opponents.random_bot import RandomBot


class HumanAgent(Agent):
    def __init__(self, player_id: int, name: str = "You"):
        super().__init__(player_id)
        self.name = name

    def _player(self, state: GameState) -> PlayerState:
        return next(p for p in state.players if p.player_id == self.player_id)

    def _prompt(self, prompt: str, choices: list[str]) -> str:
        print(f"\n{prompt}")
        for i, c in enumerate(choices):
            print(f"  [{i}] {c}")
        while True:
            raw = input("  Your choice: ").strip()
            if raw.isdigit() and 0 <= int(raw) < len(choices):
                return choices[int(raw)]
            print(f"  Invalid. Enter 0-{len(choices)-1}")

    def _show_status(self, state: GameState, player: PlayerState) -> None:
        print(f"\n{'─'*60}")
        print(f"  {player.name} | Cash: ${player.cash} | Position: {SQUARE_BY_POS[player.position].name}")
        if player.properties:
            owned = [SQUARE_BY_POS[p].name for p in sorted(player.properties)]
            print(f"  Properties: {', '.join(owned[:5])}{'...' if len(owned) > 5 else ''}")
        if player.in_jail:
            print(f"  *** IN JAIL (turn {player.jail_turns}/{3}) ***")
        print(f"{'─'*60}")

    def decide_buy(self, state: GameState, position: int) -> bool:
        player = self._player(state)
        sq = SQUARE_BY_POS[position]
        self._show_status(state, player)
        print(f"\n  You landed on: {sq.name} (${sq.price})")
        if sq.rents:
            print(f"  Rent (no houses): ${sq.rents[0]}  |  Hotel: ${sq.rents[5]}")
        choice = self._prompt("Buy this property?", ["Yes, buy it", "No, send to auction"])
        return choice.startswith("Yes")

    def auction_bid(self, state: GameState, position: int, current_high: int) -> int:
        player = self._player(state)
        sq = SQUARE_BY_POS[position]
        print(f"\n  AUCTION: {sq.name} (face value ${sq.price}) — current high bid: ${current_high}")
        print(f"  Your cash: ${player.cash}")
        while True:
            raw = input(f"  Your bid (or 0 to pass): $").strip()
            if raw.isdigit():
                bid = int(raw)
                if bid <= current_high:
                    return 0
                if bid > player.cash:
                    print("  Not enough cash!")
                    continue
                return bid
            print("  Enter a number.")

    def decide_jail(self, state: GameState) -> str:
        player = self._player(state)
        self._show_status(state, player)
        options = ["Roll for doubles (free if lucky)"]
        if player.cash >= 50:
            options.append("Pay $50 bail")
        if player.goojf_cards > 0:
            options.append(f"Use Get Out of Jail Free card ({player.goojf_cards} held)")
        choice = self._prompt("You're in jail. What do you do?", options)
        if "Pay" in choice:
            return 'pay'
        if "Free card" in choice:
            return 'goojf'
        return 'roll'

    def decide_build(self, state: GameState) -> list[tuple[int, str]]:
        player = self._player(state)
        self._show_status(state, player)
        buildable = []
        for pos in player.properties:
            sq = SQUARE_BY_POS[pos]
            if sq.square_type != SquareType.PROPERTY or sq.color_group is None:
                continue
            gpos = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
            if not all(p in player.properties for p in gpos):
                continue
            ok, reason = can_build_house(state, player, pos)
            if ok:
                buildable.append(pos)

        if not buildable:
            return []

        actions = []
        for pos in buildable:
            sq = SQUARE_BY_POS[pos]
            current = player.properties.get(pos, 0)
            label = f"hotel" if current == 4 else f"house #{current+1}"
            choice = self._prompt(
                f"Build {label} on {sq.name} (costs ${sq.house_cost})?",
                [f"Yes, build {label}", "Skip"]
            )
            if choice.startswith("Yes"):
                actions.append((pos, 'build'))

        return actions

    def decide_mortgage(self, state: GameState, amount_needed: int) -> list[int]:
        player = self._player(state)
        print(f"\n  You need ${amount_needed} to pay rent but only have ${player.cash}.")
        print("  You must mortgage properties.")
        candidates = [
            pos for pos in player.properties
            if pos not in player.mortgaged and player.properties[pos] == 0
        ]
        result, raised = [], 0
        for pos in candidates:
            sq = SQUARE_BY_POS[pos]
            choice = self._prompt(
                f"Mortgage {sq.name} for ${sq.mortgage_value}? (still need ${max(0, amount_needed - raised)})",
                [f"Yes, mortgage for ${sq.mortgage_value}", "Skip"]
            )
            if choice.startswith("Yes"):
                result.append(pos)
                raised += sq.mortgage_value
            if raised >= amount_needed:
                break
        return result

    def propose_trades(self, state: GameState) -> list[dict]:
        return []  # Human trades not implemented in CLI (complex UI)

    def evaluate_trade(self, state: GameState, offer: dict) -> bool:
        player = self._player(state)
        from_id = offer.get('from')
        from_player = next((p for p in state.players if p.player_id == from_id), None)
        give_props = [SQUARE_BY_POS[p].name for p in offer.get('give_props', [])]
        recv_props = [SQUARE_BY_POS[p].name for p in offer.get('recv_props', [])]
        give_cash = offer.get('give_cash', 0)
        recv_cash = offer.get('recv_cash', 0)

        print(f"\n  TRADE OFFER from {from_player.name if from_player else '?'}:")
        print(f"  You receive: {', '.join(give_props) or 'nothing'} + ${give_cash}")
        print(f"  You give up:  {', '.join(recv_props) or 'nothing'} + ${recv_cash}")
        choice = self._prompt("Accept this trade?", ["Accept", "Reject"])
        return choice == "Accept"


def print_board_state(state: GameState) -> None:
    print("\n" + "="*60)
    print("BOARD STATE")
    print("="*60)
    for player in state.players:
        if player.is_bankrupt:
            print(f"  {player.name}: BANKRUPT")
            continue
        pos_name = SQUARE_BY_POS[player.position].name
        jail_str = " [JAIL]" if player.in_jail else ""
        print(f"  {player.name}: ${player.cash} | {pos_name}{jail_str} | {len(player.properties)} props")
    print("="*60)


def main():
    parser = argparse.ArgumentParser(description="Land Royale: Human vs. Elizabeth")
    parser.add_argument("--players", type=int, default=2, help="Total players (1 human + N-1 Elizabeths)")
    parser.add_argument("--seed", type=int, default=None)
    parser.add_argument("--max-turns", type=int, default=300)
    args = parser.parse_args()

    n_total = max(2, min(6, args.players))
    print(f"\n{'='*60}")
    print(f"  Land Royale — Human vs. Elizabeth")
    print(f"  {n_total} players: You + {n_total-1} Elizabeth(s)")
    print(f"{'='*60}\n")

    players = [PlayerState(player_id=i, name=f"Player {i+1}" if i > 0 else "You")
               for i in range(n_total)]
    players[0].name = input("Your name (press Enter for 'You'): ").strip() or "You"

    def agent_factory(pid, name):
        if pid == 0:
            return HumanAgent(pid, name)
        return Elizabeth(pid, f"Elizabeth {pid}")

    agents = [agent_factory(i, players[i].name) for i in range(n_total)]
    config = GameConfig(max_turns=args.max_turns, rng_seed=args.seed, verbose=True)
    game = Game(players, agents, config)

    print("\nStarting game... (verbose mode: all moves printed)\n")
    winner_id = game.run()

    print_board_state(game.state)
    if winner_id is not None:
        winner = next(p for p in game.state.players if p.player_id == winner_id)
        print(f"\n🎉 {winner.name} wins in {game.state.turn_number} turns!")
    else:
        print("\nGame ended by timeout. Richest player wins.")


if __name__ == "__main__":
    main()
