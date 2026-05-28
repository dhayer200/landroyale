"""
Module 6: Housing Shortage Strategy.

The Monopoly bank has only 32 houses and 12 hotels.
When the supply runs low, strategic building decisions change:
  - Keep 4 houses (not hotels) to block opponents
  - Compute "housing pressure value" = rent loss inflicted on opponents
  - Model the house-lock equilibrium

Key groups for housing shortage warfare: Orange, Red, Yellow, Green
(high landing prob × moderate cost = best supply pressure)
"""

from engine.board import (
    SQUARE_BY_POS, COLOR_GROUP_POSITIONS, SquareType, ColorGroup,
    TOTAL_HOUSES, TOTAL_HOTELS
)
from engine.state import GameState, PlayerState


PRESSURE_GROUPS = [ColorGroup.ORANGE, ColorGroup.RED, ColorGroup.YELLOW, ColorGroup.GREEN]


def houses_used_by_player(player: PlayerState) -> int:
    """Count houses (not hotels) owned by player."""
    return sum(h for h in player.properties.values() if h < 5)


def hotels_owned_by_player(player: PlayerState) -> int:
    return sum(1 for h in player.properties.values() if h == 5)


def bank_house_supply(state: GameState) -> int:
    return state.bank.houses


def bank_hotel_supply(state: GameState) -> int:
    return state.bank.hotels


def houses_opponents_need_to_reach_target(
    player: PlayerState,
    state: GameState,
    target_houses: int = 3,
) -> int:
    """
    How many houses would opponents need to buy to reach target_houses/property
    on all their monopolized groups?
    """
    total = 0
    for other in state.active_players():
        if other.player_id == player.player_id:
            continue
        for group in ColorGroup:
            gpos = COLOR_GROUP_POSITIONS.get(group, [])
            if not gpos:
                continue
            if not all(p in other.properties for p in gpos):
                continue  # no monopoly
            for pos in gpos:
                current = other.properties.get(pos, 0)
                if current < target_houses:
                    total += target_houses - current
    return total


def house_lock_possible(
    player: PlayerState,
    state: GameState,
    target_houses: int = 3,
) -> bool:
    """
    Can we maintain a house lock? True if bank supply is low enough that
    opponents cannot reach target_houses even with current bank supply.
    """
    needed = houses_opponents_need_to_reach_target(player, state, target_houses)
    available = bank_house_supply(state)
    # Add houses that could come back if we upgrade to hotels
    houses_we_hold = houses_used_by_player(player)
    return available < needed and houses_we_hold > 0


def housing_pressure_value(
    player: PlayerState,
    state: GameState,
    landing_probs: dict[int, float],
    turns_horizon: int = 20,
) -> float:
    """
    Value of the house-lock strategy: expected rent opponents CANNOT collect
    because they are blocked from building.

    This is the bonus value of keeping 4 houses instead of upgrading to hotels.
    """
    if not house_lock_possible(player, state):
        return 0.0

    blocked_rent = 0.0
    for other in state.active_players():
        if other.player_id == player.player_id:
            continue

        for group in ColorGroup:
            gpos = COLOR_GROUP_POSITIONS.get(group, [])
            if not all(p in other.properties for p in gpos):
                continue

            for pos in gpos:
                sq = SQUARE_BY_POS[pos]
                if sq.square_type != SquareType.PROPERTY or not sq.rents:
                    continue

                current_houses = other.properties.get(pos, 0)
                if current_houses >= 3:
                    continue  # not blocked

                prob = landing_probs.get(pos, 0.0)
                # Rent they'd earn if not blocked (target = 3 houses)
                target_rent = sq.rents[3] if len(sq.rents) > 3 else sq.rents[-1]
                current_rent = sq.rents[min(current_houses, len(sq.rents)-1)]
                rent_blocked = target_rent - current_rent

                # This is rent THEY don't collect — reduces our exposure
                # We count it as a defensive benefit (avoidance value)
                visits = prob * (len(state.active_players()) - 1)
                blocked_rent += visits * rent_blocked * turns_horizon

    return blocked_rent * 0.5  # discount factor (we don't capture all of it)


def hotel_conversion_analysis(
    player: PlayerState,
    position: int,
    state: GameState,
    landing_probs: dict[int, float],
) -> dict:
    """
    Analyze whether to convert from 4 houses to hotel at a given position.
    Returns recommendation and reasoning.
    """
    sq = SQUARE_BY_POS[position]
    if player.properties.get(position, 0) != 4:
        return {"recommendation": "N/A", "reason": "Not at 4 houses"}
    if sq.square_type != SquareType.PROPERTY or not sq.rents:
        return {"recommendation": "N/A", "reason": "Not a buildable property"}

    prob = landing_probs.get(position, 0.0)
    n_opponents = len(state.active_players()) - 1
    rent_gain = sq.rents[5] - sq.rents[4]  # hotel vs 4 houses
    income_gain = rent_gain * prob * n_opponents

    pressure = housing_pressure_value(player, state, landing_probs)
    supply = bank_house_supply(state)

    # Hotel frees 4 houses but uses 1 hotel slot
    if bank_hotel_supply(state) == 0:
        return {"recommendation": "hold", "reason": "No hotels in bank"}

    if house_lock_possible(player, state) and sq.color_group in PRESSURE_GROUPS:
        return {
            "recommendation": "hold_4_houses",
            "reason": f"House lock active — pressure value ${pressure:.0f}",
            "rent_gain_if_hotel": income_gain,
            "pressure_value": pressure,
        }

    return {
        "recommendation": "upgrade_hotel",
        "reason": f"No house lock possible (bank supply {supply}); upgrade for ${rent_gain} rent gain",
        "rent_gain_if_hotel": income_gain,
    }


def supply_shortage_report(state: GameState) -> dict:
    """Snapshot of current housing supply situation."""
    houses_on_board = state.houses_on_board()
    hotels_on_board = state.hotels_on_board()

    return {
        "houses_in_bank": bank_house_supply(state),
        "hotels_in_bank": bank_hotel_supply(state),
        "houses_on_board": houses_on_board,
        "hotels_on_board": hotels_on_board,
        "total_houses_accounted": houses_on_board + bank_house_supply(state),
        "shortage_active": bank_house_supply(state) < 8,
        "critical_shortage": bank_house_supply(state) < 4,
    }
