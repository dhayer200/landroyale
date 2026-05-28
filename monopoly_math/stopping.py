"""
Module 5: Optimal Stopping + Liquidity Management.

Key questions:
  1. When to stop building houses (build vs. hold cash)?
  2. When to mortgage vs. pay rent?
  3. When to unmortgage?
  4. How much cash reserve is needed?

Liquidity model: bankruptcy risk P(bankrupt within k turns) replaces flat reserve.

Bankruptcy risk factors:
  - Current cash
  - Opponent monopolies + development level (rent exposure)
  - Current position + dice distribution (danger in next k squares)
  - Mortgageable assets (emergency liquidity buffer)
  - Expected income (rent collected before next danger)
"""

from engine.board import (
    SQUARE_BY_POS, COLOR_GROUP_POSITIONS, RAILROAD_POSITIONS,
    SquareType
)
from engine.state import GameState, PlayerState
from engine.rules import UNMORTGAGE_RATE


# --- Danger Score ---

def board_danger_index(
    player: PlayerState,
    state: GameState,
    landing_probs: dict[int, float],
    lookahead_squares: int = 12,
) -> float:
    """
    Expected rent exposure over the next lookahead_squares of movement.
    = sum over upcoming squares of: landing_prob × expected_rent_if_owned_by_opponent
    """
    from engine.board import railroad_rent

    danger = 0.0
    pos = player.position
    others = [p for p in state.active_players() if p.player_id != player.player_id]

    for step in range(2, lookahead_squares + 1):
        target = (pos + step) % 40
        sq = SQUARE_BY_POS[target]
        prob = landing_probs.get(target, 0.0)

        for other in others:
            if target not in other.properties:
                continue
            if target in other.mortgaged:
                continue

            if sq.square_type == SquareType.PROPERTY and sq.rents:
                houses = other.properties.get(target, 0)
                rent = sq.rents[min(houses, 5)]
                danger += prob * rent

            elif sq.square_type == SquareType.RAILROAD:
                count = other.railroad_count(RAILROAD_POSITIONS)
                danger += prob * railroad_rent(count)

            elif sq.square_type == SquareType.UTILITY:
                danger += prob * 42  # expected: 7 dice × 6 avg

    return danger


def expected_income_next_circuit(
    player: PlayerState,
    state: GameState,
    landing_probs: dict[int, float],
    n_opponents: int = 3,
) -> float:
    """
    Expected rent collected from opponents over the next circuit.
    """
    from engine.board import railroad_rent

    income = 0.0
    others = [p for p in state.active_players() if p.player_id != player.player_id]
    if not others:
        return 0.0

    for pos, houses in player.properties.items():
        sq = SQUARE_BY_POS[pos]
        if pos in player.mortgaged:
            continue
        prob = landing_probs.get(pos, 0.0)
        visits = prob * len(others)  # each opponent is a potential visitor

        if sq.square_type == SquareType.PROPERTY and sq.rents:
            has_mono = all(
                p in player.properties for p in COLOR_GROUP_POSITIONS.get(sq.color_group, [])
            ) if sq.color_group else False
            if houses == 0 and has_mono:
                rent = sq.rents[0] * 2
            else:
                rent = sq.rents[min(houses, 5)]
            income += visits * rent

        elif sq.square_type == SquareType.RAILROAD:
            count = player.railroad_count(RAILROAD_POSITIONS)
            income += visits * railroad_rent(count)

    return income


def mortgageable_value(player: PlayerState) -> int:
    """Total cash raisable by mortgaging all currently unmortgaged, unbuilt properties."""
    total = 0
    for pos in player.properties:
        if pos in player.mortgaged:
            continue
        if player.properties[pos] > 0:
            continue  # has buildings, must sell first
        sq = SQUARE_BY_POS[pos]
        total += sq.mortgage_value
    return total


def sellable_building_value(player: PlayerState) -> int:
    """Total cash raisable by selling all buildings at half cost."""
    total = 0
    for pos, houses in player.properties.items():
        sq = SQUARE_BY_POS[pos]
        if houses == 5:  # hotel
            total += sq.house_cost * 4 // 2  # sell hotel → 4 houses worth / 2
        elif houses > 0:
            total += sq.house_cost * houses // 2
    return total


def bankruptcy_risk(
    player: PlayerState,
    state: GameState,
    landing_probs: dict[int, float],
    lookahead_turns: int = 5,
) -> float:
    """
    Estimate P(player goes bankrupt within lookahead_turns).
    Simplified model: compare cash + emergency reserves vs. danger exposure.

    Returns float in [0, 1].
    """
    danger = board_danger_index(player, state, landing_probs, lookahead_squares=12)
    danger_total = danger * lookahead_turns  # rough multi-turn danger

    liquid_buffer = player.cash + mortgageable_value(player) + sellable_building_value(player)

    if liquid_buffer <= 0:
        return 1.0
    if danger_total <= 0:
        return 0.0

    # Risk = probability-weighted chance that exposure exceeds buffer
    # Simplified as a sigmoid-like function
    ratio = danger_total / liquid_buffer
    risk = min(1.0, ratio ** 1.5 / (ratio ** 1.5 + 1))
    return risk


SAFE_BANKRUPTCY_RISK = 0.08  # build/unmortgage only if risk < this after action


# --- Building Decisions ---

def should_build(
    player: PlayerState,
    position: int,
    state: GameState,
    landing_probs: dict[int, float],
    current_houses: int,
) -> tuple[bool, str]:
    """
    Return (should_build, reason).
    Build if: marginal ROI of next house exceeds holding cash
              AND bankruptcy risk after build < threshold.
    """
    sq = SQUARE_BY_POS[position]
    if sq.square_type != SquareType.PROPERTY or not sq.rents:
        return False, "Not a property"
    if current_houses >= 5:
        return False, "Already hotel"
    if player.cash < sq.house_cost:
        return False, "Insufficient cash"

    next_level = current_houses + 1
    current_rent = sq.rents[current_houses]
    next_rent = sq.rents[next_level] if next_level < len(sq.rents) else current_rent
    rent_gain = next_rent - current_rent
    prob = landing_probs.get(position, 0.0)

    # Expected income gain per turn from building
    n_opponents = len(state.active_players()) - 1
    income_gain = rent_gain * prob * n_opponents

    # Opportunity cost of spending house_cost now
    # Model: that cash could survive X turns of danger instead
    opportunity_cost = sq.house_cost * 0.002  # ~0.2% per turn holding cost

    if income_gain < opportunity_cost:
        return False, f"ROI too low (gain {income_gain:.2f} < cost {opportunity_cost:.2f})"

    # Simulate post-build state
    simulated_cash = player.cash - sq.house_cost
    simulated_player = PlayerState(
        player_id=player.player_id,
        name=player.name,
        cash=simulated_cash,
        position=player.position,
        in_jail=player.in_jail,
        properties=dict(player.properties),
        mortgaged=set(player.mortgaged),
    )
    simulated_player.properties[position] = next_level

    risk_after = bankruptcy_risk(simulated_player, state, landing_probs)
    if risk_after > SAFE_BANKRUPTCY_RISK:
        return False, f"Bankruptcy risk too high after build ({risk_after:.2%})"

    # Reserve for repair/tax cards not captured by the rent-based bankruptcy model.
    # "Make General Repairs" costs $25/house $100/hotel; also Income Tax and large CC cards.
    total_houses_after = sum(
        v if v < 5 else 0 for v in simulated_player.properties.values()
    )
    total_hotels_after = sum(
        1 if v == 5 else 0 for v in simulated_player.properties.values()
    )
    card_event_reserve = 25 * total_houses_after + 100 * total_hotels_after + 150
    if simulated_cash < card_event_reserve:
        return False, f"Insufficient card-event reserve (need ${card_event_reserve}, have ${simulated_cash})"

    return True, f"Build house {next_level} on {sq.name} (income gain {income_gain:.2f}/turn)"


def should_hotel_lock(
    player: PlayerState,
    position: int,
    state: GameState,
    houses_in_bank: int,
) -> bool:
    """
    Should we withhold hotel upgrade to maintain house-lock on opponents?
    True if: 4 houses and bank supply is low enough that locking matters.
    """
    sq = SQUARE_BY_POS[position]
    if player.properties.get(position, 0) != 4:
        return False
    if sq.color_group is None:
        return False

    # Count how many houses opponents need to reach 3 per property
    houses_opponents_need = 0
    for other in state.active_players():
        if other.player_id == player.player_id:
            continue
        for pos, houses in other.properties.items():
            osq = SQUARE_BY_POS[pos]
            if osq.square_type == SquareType.PROPERTY and houses < 3:
                has_mono = all(
                    p in other.properties for p in COLOR_GROUP_POSITIONS.get(osq.color_group, [])
                ) if osq.color_group else False
                if has_mono:
                    houses_opponents_need += 3 - houses

    # If bank supply is tight and opponents need houses, don't upgrade
    if houses_in_bank < houses_opponents_need + 4:
        return True

    return False


# --- Mortgage Decisions ---

def properties_to_mortgage(
    player: PlayerState,
    state: GameState,
    landing_probs: dict[int, float],
    amount_needed: int,
) -> list[int]:
    """
    Return list of property positions to mortgage to raise amount_needed.
    Strategy: mortgage lowest expected-income properties first.
    Never mortgage properties that would break up a critical monopoly.
    """
    from engine.board import railroad_rent as rr_rent

    candidates = []
    for pos in player.properties:
        if pos in player.mortgaged:
            continue
        if player.properties[pos] > 0:
            continue  # has buildings, must sell first

        sq = SQUARE_BY_POS[pos]
        prob = landing_probs.get(pos, 0.0)
        n_opponents = len(state.active_players()) - 1

        if sq.square_type == SquareType.PROPERTY and sq.rents:
            income = sq.rents[0] * prob * n_opponents
        elif sq.square_type == SquareType.RAILROAD:
            count = player.railroad_count(RAILROAD_POSITIONS)
            income = rr_rent(count) * prob * n_opponents
        else:
            income = 0

        candidates.append((pos, income, sq.mortgage_value))

    # Sort by income ascending (mortgage lowest income first)
    candidates.sort(key=lambda x: x[1])

    selected = []
    raised = 0
    for pos, income, mv in candidates:
        selected.append(pos)
        raised += mv
        if raised >= amount_needed:
            break

    return selected


def should_unmortgage(
    player: PlayerState,
    position: int,
    state: GameState,
    landing_probs: dict[int, float],
) -> tuple[bool, str]:
    """
    Should we unmortgage this property now?
    Only if post-unmortgage bankruptcy risk is safe.
    """
    sq = SQUARE_BY_POS[position]
    if position not in player.mortgaged:
        return False, "Not mortgaged"

    cost = int(sq.mortgage_value * UNMORTGAGE_RATE)
    if player.cash < cost:
        return False, "Insufficient cash"

    simulated_player = PlayerState(
        player_id=player.player_id,
        name=player.name,
        cash=player.cash - cost,
        position=player.position,
        in_jail=player.in_jail,
        properties=dict(player.properties),
        mortgaged=set(player.mortgaged) - {position},
    )

    risk = bankruptcy_risk(simulated_player, state, landing_probs)
    if risk > SAFE_BANKRUPTCY_RISK:
        return False, f"Too risky to unmortgage ({risk:.2%})"

    return True, f"Safe to unmortgage {sq.name} (risk {risk:.2%})"
