"""
Elizabeth — Land Royale's expert Monopoly agent.

Named after Elizabeth Magie, inventor of The Landlord's Game (1903),
the direct precursor to Monopoly.

Elizabeth is a formula-based expert agent. Every decision is a closed-form
calculation derived from the math modules. She does not learn or search —
she reasons. Her decisions are:

  BUY       → Markov-weighted NPV > price AND liquidity safe
  BID       → open-ascending ceiling from game_theory module
  TRADE     → win-probability delta framework
  BUILD     → optimal stopping rule + housing shortage check
  MORTGAGE  → lowest landing-prob properties first
  JAIL      → phase-aware (leave in acquisition, stay in endgame)
  GOOJF     → use if expected rent avoided > card trade value
"""

import copy
from dataclasses import dataclass
from typing import Any

from engine.game import Agent
from engine.board import SQUARE_BY_POS, COLOR_GROUP_POSITIONS, RAILROAD_POSITIONS, SquareType
from engine.state import GameState, PlayerState

from monopoly_math.markov import landing_prob_by_position
from monopoly_math.valuation import value_all_properties, cashflow_value, investment_at_level
from monopoly_math.game_theory import (
    detect_phase, auction_ceiling, evaluate_trade_offer, goojf_value, blocking_priority
)
from monopoly_math.stopping import (
    bankruptcy_risk, should_build, properties_to_mortgage, board_danger_index
)
from monopoly_math.housing import hotel_conversion_analysis
from bot.evaluation import evaluate, win_probability_estimate

# Buy decision: only buy if expected NPV exceeds price by this margin
BUY_NPV_MARGIN = 0.0      # zero margin = buy if NPV >= price
# Trade acceptance threshold
TRADE_WIN_DELTA_THRESHOLD = 0.02


@dataclass
class MoveOption:
    action: str
    target: Any               # position, amount, or other action-specific data
    win_prob_before: float
    win_prob_after: float
    win_prob_delta: float
    score: float
    reasoning: str
    risk_flag: str = ""


class Elizabeth(Agent):
    def __init__(self, player_id: int, name: str = "Elizabeth"):
        super().__init__(player_id)
        self.name = name
        self._landing_probs: dict[int, float] | None = None

    def _probs(self) -> dict[int, float]:
        if self._landing_probs is None:
            self._landing_probs = landing_prob_by_position()
        return self._landing_probs

    def _player(self, state: GameState) -> PlayerState:
        return next(p for p in state.players if p.player_id == self.player_id)

    def _property_values(self, state: GameState):
        player = self._player(state)
        opponents = {pos: pid for pid, p in enumerate(state.players)
                     for pos in p.properties if pid != self.player_id}
        return value_all_properties(
            landing_probs=self._probs(),
            n_opponents=len(state.active_players()) - 1,
            opponent_properties=opponents,
            player_cash=player.cash,
            player_total_assets=player.net_worth(SQUARE_BY_POS),
            houses_in_bank=state.bank.houses,
        )

    # --- Core Agent Interface ---

    def decide_buy(self, state: GameState, position: int) -> bool:
        """Buy if NPV-adjusted value >= price AND bankruptcy risk stays safe after purchase."""
        player = self._player(state)
        sq = SQUARE_BY_POS[position]
        probs = self._probs()

        if player.cash < sq.price:
            return False

        # Simulate post-purchase state
        simulated = PlayerState(
            player_id=player.player_id, name=player.name,
            cash=player.cash - sq.price, position=player.position,
            in_jail=player.in_jail, properties=dict(player.properties),
            mortgaged=set(player.mortgaged),
        )
        simulated.properties[position] = 0

        risk_after = bankruptcy_risk(simulated, state, probs)
        if risk_after > 0.15:
            return False

        phase = detect_phase(state)
        if phase == 'acquisition':
            # Keep a meaningful cash reserve to survive taxes and bad Chance cards.
            MIN_RESERVE = max(250, sq.price // 2)
            if (player.cash - sq.price) < MIN_RESERVE:
                return False

            # Group-completion awareness: don't buy scattered properties across
            # groups we can't complete. Prioritize groups where we're already close.
            if sq.color_group is not None:
                gpos = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
                my_in_group = sum(1 for p in gpos if p in player.properties)
                # How many group properties does any single opponent own?
                opp_in_group = max(
                    (sum(1 for p in gpos if p in opp.properties)
                     for opp in state.active_players() if opp.player_id != self.player_id),
                    default=0
                )
                group_size = len(gpos)

                if my_in_group > 0:
                    # Already have stake in group → buy to advance monopoly
                    return True
                if opp_in_group >= group_size - 1:
                    # Opponent can complete without us → buy to block
                    return True
                # First property in group: only buy high-value groups or railroads
                from monopoly_math.valuation import HOUSING_PRESSURE_GROUPS
                if sq.color_group in HOUSING_PRESSURE_GROUPS:
                    return True  # orange/red/yellow/green are high-value anchor buys
                # For other first-in-group buys, only buy if cheap enough
                # (cheap = we can likely complete the group before going broke)
                group_total_cost = sum(SQUARE_BY_POS[p].price for p in gpos)
                return group_total_cost <= player.cash * 0.7

            # Railroads and utilities: always buy if affordable
            return True

        # Development/endgame: NPV-adjusted comparison
        # cashflow_value is a per-turn rate; scale by game horizon to get NPV
        HORIZON = 80
        n_opp = len(state.active_players()) - 1
        cf_per_turn = cashflow_value(position, probs.get(position, 0), n_opp)
        pv = self._property_values(state)
        prop_val = pv.get(position)
        if prop_val is None:
            return True

        # NPV = cf per turn × horizon + other NPV components (already horizon-scaled)
        npv = (cf_per_turn * HORIZON
               + prop_val.monopoly_completion_value
               + prop_val.blocking_value
               + prop_val.housing_pressure_value
               - prop_val.liquidity_cost)
        return npv >= sq.price * (1 - BUY_NPV_MARGIN)

    def auction_bid(self, state: GameState, position: int, current_high: int) -> int:
        """Bid up to computed ceiling using auction theory."""
        player = self._player(state)
        pv = self._property_values(state)
        valuation = auction_ceiling(position, player, state, self._probs(), pv)

        if current_high >= valuation.ceiling:
            return 0  # pass

        next_bid = current_high + max(10, int((valuation.ceiling - current_high) * 0.3))
        return min(int(next_bid), int(valuation.ceiling), player.cash)

    def decide_jail(self, state: GameState) -> str:
        """Phase-aware jail decision."""
        player = self._player(state)
        phase = detect_phase(state)
        probs = self._probs()

        if phase == 'acquisition':
            # Leave jail immediately to buy properties
            if player.goojf_cards > 0:
                return 'goojf'
            if player.cash >= 50:
                return 'pay'
            return 'roll'

        if phase == 'development':
            if player.jail_turns == 0:
                return 'roll'  # try doubles first (free if lucky)
            if player.goojf_cards > 0:
                return 'goojf'
            return 'pay' if player.cash >= 50 else 'roll'

        # Endgame: stay in jail to avoid rent
        danger = board_danger_index(player, state, probs, lookahead_squares=12)
        goojf_val = goojf_value(player, state, probs)

        if danger < 50:
            # Low danger — not worth staying in jail
            return 'pay' if player.cash >= 50 else 'roll'

        # High danger: stay in jail
        if player.jail_turns >= 2 and player.goojf_cards > 0:
            # Only 1 more forced turn — save GOOJF card if valuable
            if goojf_val > 100:
                return 'roll'
            return 'goojf'

        return 'roll'  # try to roll doubles, stay in jail

    def decide_build(self, state: GameState) -> list[tuple[int, str]]:
        """Return building actions for this turn."""
        player = self._player(state)
        probs = self._probs()
        actions = []

        for pos in list(player.properties.keys()):
            sq = SQUARE_BY_POS[pos]
            if sq.square_type != SquareType.PROPERTY:
                continue
            if sq.color_group is None:
                continue

            # Check monopoly
            gpos = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
            if not all(p in player.properties for p in gpos):
                continue

            current = player.properties.get(pos, 0)

            # Hotel conversion check
            if current == 4:
                analysis = hotel_conversion_analysis(player, pos, state, probs)
                if analysis.get("recommendation") == "upgrade_hotel":
                    ok, reason = should_build(player, pos, state, probs, current)
                    if ok:
                        actions.append((pos, 'build'))
                # else: hold at 4 houses (house lock)
            elif current < 4:
                ok, reason = should_build(player, pos, state, probs, current)
                if ok:
                    actions.append((pos, 'build'))

        return actions

    def decide_mortgage(self, state: GameState, amount_needed: int) -> list[int]:
        """Return positions to mortgage to raise amount_needed."""
        player = self._player(state)
        return properties_to_mortgage(player, state, self._probs(), amount_needed)

    def propose_trades(self, state: GameState) -> list[dict]:
        """Propose trades that improve Elizabeth's win probability."""
        player = self._player(state)
        probs = self._probs()
        pv = self._property_values(state)
        phase = detect_phase(state)

        if phase != 'acquisition' and phase != 'development':
            return []  # don't trade in endgame usually

        trades = []
        active_opponents = [p for p in state.active_players() if p.player_id != self.player_id]

        for opp in active_opponents:
            # Look for monopoly-completing trades
            for group_color, gpos in COLOR_GROUP_POSITIONS.items():
                my_in_group = [p for p in gpos if p in player.properties]
                opp_in_group = [p for p in gpos if p in opp.properties]

                if len(my_in_group) == 0 or len(opp_in_group) == 0:
                    continue
                if len(my_in_group) + len(opp_in_group) != len(gpos):
                    continue  # can't complete this group

                # I could give opp a different group's property and get this group
                # Simplified: offer opp's missing piece for my missing piece + cash buffer
                if len(opp_in_group) == len(gpos) - 1:
                    # I own the piece opp needs
                    missing_for_me = [p for p in gpos if p not in player.properties and p not in opp.properties]
                    if missing_for_me:
                        continue

                    # What can I offer in return?
                    # Look for a group opp might want that I have pieces of
                    for gpos2 in COLOR_GROUP_POSITIONS.values():
                        if gpos2 == gpos:
                            continue
                        opp_wants = [p for p in gpos2 if p in player.properties]
                        if not opp_wants:
                            continue

                        offer = {
                            'from': player.player_id,
                            'to': opp.player_id,
                            'give_props': opp_in_group[-1:],    # give opp one of their group props
                            'recv_props': opp_wants[:1],         # receive one I want
                            'give_cash': 0,
                            'recv_cash': 0,
                            'give_goojf': 0,
                            'recv_goojf': 0,
                        }
                        trades.append(offer)
                        break  # one offer per opponent per group

        return trades[:2]  # cap at 2 proposals per turn

    def evaluate_trade(self, state: GameState, offer: dict) -> bool:
        """Evaluate incoming trade from another player."""
        player = self._player(state)
        pv = self._property_values(state)
        probs = self._probs()

        def liq_model(p, s):
            return bankruptcy_risk(p, s, probs)

        result = evaluate_trade_offer(
            offer=offer,
            my_player=player,
            state=state,
            landing_probs=probs,
            property_values=pv,
            liquidity_model=liq_model,
            acceptance_threshold=TRADE_WIN_DELTA_THRESHOLD,
        )
        return result.recommendation == 'accept'

    # --- Top-5 Move Analysis (Stockfish-style) ---

    def top_moves(self, state: GameState, context: str = "general") -> list[MoveOption]:
        """
        Generate and rank the top 5 moves for the current game state.
        context: 'buy', 'auction', 'build', 'trade', 'jail', 'general'
        Returns list of MoveOption sorted by win_prob_delta descending.
        """
        player = self._player(state)
        probs = self._probs()
        pv = self._property_values(state)
        phase = detect_phase(state)
        options: list[MoveOption] = []

        win_before = win_probability_estimate(player, state)

        def make_option(action, target, new_state_fn, reasoning, risk="") -> MoveOption:
            """Simulate action, compute new win prob."""
            try:
                new_state = copy.deepcopy(state)
                new_player = next(p for p in new_state.players if p.player_id == self.player_id)
                new_state_fn(new_player, new_state)
                win_after = win_probability_estimate(new_player, new_state)
            except Exception:
                win_after = win_before
            delta = win_after - win_before
            return MoveOption(
                action=action, target=target,
                win_prob_before=win_before, win_prob_after=win_after,
                win_prob_delta=delta,
                score=delta * 1000,
                reasoning=reasoning,
                risk_flag=risk,
            )

        # --- Buy options ---
        position = player.position
        sq = SQUARE_BY_POS[position]
        if sq.square_type in (SquareType.PROPERTY, SquareType.RAILROAD, SquareType.UTILITY):
            if state.owner_of(position) is None and player.cash >= sq.price:
                prop_val = pv.get(position)
                cf_val = prop_val.cashflow_value if prop_val else 0

                options.append(make_option(
                    action="BUY",
                    target=position,
                    new_state_fn=lambda p, s: _sim_buy(p, s, position),
                    reasoning=f"Buy {sq.name} at ${sq.price}. "
                               f"Expected income: ${cf_val:.2f}/turn. "
                               f"Monopoly completion value: ${prop_val.monopoly_completion_value:.0f}." if prop_val else f"Buy {sq.name}",
                    risk=f"Leaves ${player.cash - sq.price} cash" if player.cash - sq.price < 200 else "",
                ))

                options.append(make_option(
                    action="DECLINE (auction)",
                    target=position,
                    new_state_fn=lambda p, s: None,
                    reasoning=f"Decline {sq.name}, send to auction. "
                               f"Could acquire cheaper if others underbid.",
                ))

        # --- Build options ---
        for pos in player.properties:
            osq = SQUARE_BY_POS[pos]
            if osq.square_type != SquareType.PROPERTY or osq.color_group is None:
                continue
            gpos = COLOR_GROUP_POSITIONS.get(osq.color_group, [])
            if not all(p in player.properties for p in gpos):
                continue
            current = player.properties.get(pos, 0)
            if current >= 5 or player.cash < osq.house_cost:
                continue
            ok, reason_str = should_build(player, pos, state, probs, current)
            level_name = "hotel" if current == 4 else f"house #{current+1}"
            rent_next = osq.rents[current + 1] if current + 1 < len(osq.rents) else osq.rents[-1]

            options.append(make_option(
                action=f"BUILD {level_name.upper()}",
                target=pos,
                new_state_fn=lambda p, s, _pos=pos, _lvl=current+1: _sim_build(p, s, _pos, _lvl),
                reasoning=f"Build {level_name} on {osq.name}. "
                           f"Rent becomes ${rent_next}/visit. "
                           f"{'ROI optimal at 3 houses.' if current == 2 else ''}",
                risk="" if ok else reason_str,
            ))

        # --- Mortgage options (if cash is low) ---
        if player.cash < 200:
            for pos in player.properties:
                if pos in player.mortgaged or player.properties.get(pos, 0) > 0:
                    continue
                msq = SQUARE_BY_POS[pos]
                options.append(make_option(
                    action="MORTGAGE",
                    target=pos,
                    new_state_fn=lambda p, s, _pos=pos: _sim_mortgage(p, s, _pos),
                    reasoning=f"Mortgage {msq.name} for ${msq.mortgage_value}. "
                               f"Relieves cash pressure. "
                               f"Unmortgage later costs ${int(msq.mortgage_value * 1.10)}.",
                    risk="Loses rent income until unmortgaged",
                ))

        # --- Jail options ---
        if player.in_jail:
            options.append(make_option(
                action="PAY BAIL $50",
                target=50,
                new_state_fn=lambda p, s: _sim_jail_pay(p),
                reasoning=f"Pay $50 bail, exit jail. "
                           f"Phase: {phase}. "
                           f"{'Recommended in acquisition phase.' if phase == 'acquisition' else ''}",
            ))
            if player.goojf_cards > 0:
                options.append(make_option(
                    action="USE GOOJF CARD",
                    target="card",
                    new_state_fn=lambda p, s: _sim_jail_goojf(p),
                    reasoning="Use Get Out of Jail Free card. Free exit.",
                ))
            options.append(make_option(
                action="STAY IN JAIL (roll)",
                target="roll",
                new_state_fn=lambda p, s: None,
                reasoning=f"Roll for doubles, stay in jail if miss. "
                           f"Endgame safety value: avoid landing on developed properties.",
            ))

        # Keep hold option
        options.append(make_option(
            action="HOLD / DO NOTHING",
            target=None,
            new_state_fn=lambda p, s: None,
            reasoning="Make no active decision this turn. "
                       "Preserve cash for future opportunities or rent payments.",
        ))

        options.sort(key=lambda o: o.win_prob_delta, reverse=True)
        return options[:5]


# --- Simulation helpers for top_moves ---

def _sim_buy(player: PlayerState, state: GameState, position: int) -> None:
    sq = SQUARE_BY_POS[position]
    player.cash -= sq.price
    player.properties[position] = 0
    state.ownership[position] = player.player_id


def _sim_build(player: PlayerState, state: GameState, position: int, level: int) -> None:
    sq = SQUARE_BY_POS[position]
    player.cash -= sq.house_cost
    player.properties[position] = level
    if level == 5:
        state.bank.hotels -= 1
    else:
        state.bank.houses -= 1


def _sim_mortgage(player: PlayerState, state: GameState, position: int) -> None:
    sq = SQUARE_BY_POS[position]
    player.mortgaged.add(position)
    player.cash += sq.mortgage_value


def _sim_jail_pay(player: PlayerState) -> None:
    player.cash -= 50
    player.in_jail = False
    player.jail_turns = 0


def _sim_jail_goojf(player: PlayerState) -> None:
    player.goojf_cards -= 1
    player.in_jail = False
    player.jail_turns = 0
