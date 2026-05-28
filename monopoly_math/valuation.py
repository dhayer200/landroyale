"""
Module 2: Multi-component property valuation.

Components:
  cashflow_value       — expected income per turn (landing prob × rent)
  monopoly_completion  — marginal value of completing a color group
  blocking_value       — value of denying opponents a set
  housing_pressure     — value of enabling housing shortage warfare
  liquidity_cost       — opportunity cost of capital tied up
  win_prob_delta       — simulated win rate change (filled in by simulation)
"""

from dataclasses import dataclass, field
from typing import Optional
import numpy as np

from engine.board import (
    BOARD, SQUARE_BY_POS, COLOR_GROUP_POSITIONS, RAILROAD_POSITIONS, UTILITY_POSITIONS,
    SquareType, ColorGroup, railroad_rent, utility_rent
)


@dataclass
class PropertyValue:
    position: int
    name: str
    color_group: Optional[ColorGroup]

    # Per development level: (0 houses, 1h, 2h, 3h, 4h, hotel)
    cashflow_by_level: list[float] = field(default_factory=list)

    # At current development level
    cashflow_value: float = 0.0
    monopoly_completion_value: float = 0.0
    blocking_value: float = 0.0
    housing_pressure_value: float = 0.0
    liquidity_cost: float = 0.0
    win_prob_delta: float = 0.0

    @property
    def total_value(self) -> float:
        return (
            self.cashflow_value
            + self.monopoly_completion_value
            + self.blocking_value
            + self.housing_pressure_value
            - self.liquidity_cost
            + self.win_prob_delta
        )

    def roi_at_level(self, level: int, total_investment: float) -> float:
        if total_investment <= 0 or level >= len(self.cashflow_by_level):
            return 0.0
        return self.cashflow_by_level[level] / total_investment


# Expected turns per full circuit (proxy for income frequency)
TURNS_PER_CIRCUIT = 6.0  # ~6 turns to go around the board on average


def _expected_visits_per_turn(landing_prob: float, n_opponents: int) -> float:
    """Expected rent-collection events per turn for this property."""
    return landing_prob * n_opponents


def cashflow_value(position: int, landing_prob: float, n_opponents: int = 3,
                   has_monopoly: bool = False, houses: int = 0) -> float:
    """Expected rent income per turn at given development level."""
    sq = SQUARE_BY_POS[position]
    visits = _expected_visits_per_turn(landing_prob, n_opponents)

    if sq.square_type == SquareType.RAILROAD:
        # Assume you own N railroads for context; default to 1 for isolation
        # Caller should pass actual count via a wrapper
        return visits * railroad_rent(1)

    if sq.square_type == SquareType.UTILITY:
        return visits * utility_rent(1, 7)  # expected dice roll = 7

    if sq.square_type == SquareType.PROPERTY and sq.rents:
        if houses == 0 and has_monopoly:
            rent = sq.rents[0] * 2
        else:
            rent = sq.rents[min(houses, 5)]
        return visits * rent

    return 0.0


def cashflow_by_level(position: int, landing_prob: float, n_opponents: int = 3) -> list[float]:
    """Returns expected rent per turn at each development level [0-5]."""
    sq = SQUARE_BY_POS[position]
    if sq.square_type != SquareType.PROPERTY or not sq.rents:
        # Railroads/utilities don't develop
        visits = _expected_visits_per_turn(landing_prob, n_opponents)
        if sq.square_type == SquareType.RAILROAD:
            return [visits * railroad_rent(i+1) if i < 4 else 0.0 for i in range(6)]
        return [0.0] * 6

    visits = _expected_visits_per_turn(landing_prob, n_opponents)
    result = []
    for level in range(6):
        if level == 0:
            result.append(visits * sq.rents[0])  # without monopoly bonus (conservative)
        else:
            result.append(visits * sq.rents[level])
    return result


def investment_at_level(position: int, level: int) -> float:
    """Total cash invested to reach development level (purchase + houses)."""
    sq = SQUARE_BY_POS[position]
    if sq.square_type != SquareType.PROPERTY:
        return float(sq.price)
    base = float(sq.price)
    if level == 5:  # hotel
        return base + sq.house_cost * 5
    return base + sq.house_cost * level


def monopoly_completion_value(
    position: int,
    landing_probs: dict[int, float],
    n_opponents: int = 3,
    turns_horizon: int = 40
) -> float:
    """
    Marginal value of completing the color group containing position.
    = sum of expected rent gains from all group properties after monopoly activation.
    """
    sq = SQUARE_BY_POS[position]
    if sq.color_group is None:
        return 0.0

    group_positions = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
    total = 0.0
    for pos in group_positions:
        gsq = SQUARE_BY_POS[pos]
        prob = landing_probs.get(pos, 0.0)
        visits = _expected_visits_per_turn(prob, n_opponents)
        # Gain from monopoly = double base rent × horizon turns
        monopoly_rent = gsq.rents[0] * 2 if gsq.rents else 0
        single_rent = gsq.rents[0] if gsq.rents else 0
        gain_per_turn = visits * (monopoly_rent - single_rent)
        total += gain_per_turn * turns_horizon
    return total


# Groups known to create effective housing shortage warfare
HOUSING_PRESSURE_GROUPS = {ColorGroup.ORANGE, ColorGroup.RED, ColorGroup.YELLOW, ColorGroup.GREEN}

def housing_pressure_value(position: int, houses_in_bank: int = 32) -> float:
    """
    Bonus value if this group enables house-lock strategy.
    Higher when bank supply is low.
    """
    sq = SQUARE_BY_POS[position]
    if sq.color_group not in HOUSING_PRESSURE_GROUPS:
        return 0.0
    # Value scales inversely with available houses
    scarcity = max(0, 1 - houses_in_bank / 32)
    base_pressure = 200  # arbitrary unit; calibrated against simulation
    return base_pressure * scarcity


def liquidity_cost(position: int, cash: int, total_assets: int) -> float:
    """
    Opportunity cost of capital tied up in this property.
    Higher when the player is cash-poor.
    """
    sq = SQUARE_BY_POS[position]
    if cash <= 0 or total_assets <= 0:
        return float(sq.price)
    cash_ratio = cash / total_assets
    # High liquidity cost when cash ratio is low (stretched thin)
    return sq.price * max(0, 1 - cash_ratio)


def blocking_value(
    position: int,
    opponent_properties: dict[int, int],  # position -> owner player_id
    landing_probs: dict[int, float],
    n_opponents: int = 3,
    turns_horizon: int = 40
) -> float:
    """
    Value of owning this property to prevent an opponent's monopoly.
    = expected rent loss we avoid by blocking.
    """
    sq = SQUARE_BY_POS[position]
    if sq.color_group is None:
        return 0.0

    group_positions = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
    # Check if any opponent owns properties in this group
    opponent_count_in_group = sum(
        1 for pos in group_positions
        if pos != position and pos in opponent_properties
    )
    if opponent_count_in_group == 0:
        return 0.0

    # If all other properties in group are owned by same opponent, this is critical
    unique_opponents = set(opponent_properties.get(pos) for pos in group_positions
                           if pos != position and pos in opponent_properties)
    if len(unique_opponents) != 1:
        return 0.0  # split among multiple opponents, blocking less valuable

    # Value = expected rent we'd pay if opponent completed monopoly
    total = 0.0
    for pos in group_positions:
        gsq = SQUARE_BY_POS[pos]
        prob = landing_probs.get(pos, 0.0)
        # Expected rent with hotel (worst case for us)
        hotel_rent = gsq.rents[5] if len(gsq.rents) >= 6 else (gsq.rents[len(gsq.rents)-1] if gsq.rents else 0)
        visits_per_turn = prob  # we land on their property
        total += visits_per_turn * hotel_rent * turns_horizon

    return total * (opponent_count_in_group / (len(group_positions) - 1))


def value_all_properties(
    landing_probs: dict[int, float],
    n_opponents: int = 3,
    opponent_properties: dict[int, int] | None = None,
    player_cash: int = 1500,
    player_total_assets: int = 1500,
    houses_in_bank: int = 32,
) -> dict[int, PropertyValue]:
    """Compute multi-component value for all buyable properties."""
    opponent_properties = opponent_properties or {}
    result = {}

    for sq in BOARD:
        if sq.square_type not in (SquareType.PROPERTY, SquareType.RAILROAD, SquareType.UTILITY):
            continue

        prob = landing_probs.get(sq.position, 0.0)
        pv = PropertyValue(position=sq.position, name=sq.name, color_group=sq.color_group)

        pv.cashflow_by_level = cashflow_by_level(sq.position, prob, n_opponents)
        pv.cashflow_value = pv.cashflow_by_level[0]

        pv.monopoly_completion_value = monopoly_completion_value(
            sq.position, landing_probs, n_opponents
        )
        pv.blocking_value = blocking_value(
            sq.position, opponent_properties, landing_probs, n_opponents
        )
        pv.housing_pressure_value = housing_pressure_value(sq.position, houses_in_bank)
        pv.liquidity_cost = liquidity_cost(sq.position, player_cash, player_total_assets)

        result[sq.position] = pv

    return result


def roi_curve(position: int, landing_prob: float, n_opponents: int = 3) -> list[tuple[int, float]]:
    """
    Returns [(houses, roi_per_turn), ...] for levels 0-5.
    ROI = expected rent per turn / total investment.
    """
    sq = SQUARE_BY_POS[position]
    if sq.square_type != SquareType.PROPERTY:
        return []
    visits = _expected_visits_per_turn(landing_prob, n_opponents)
    result = []
    for level in range(6):
        rent = sq.rents[level]
        invest = investment_at_level(position, level)
        roi = (visits * rent) / invest if invest > 0 else 0
        result.append((level, roi))
    return result


def optimal_development_level(position: int, landing_prob: float, n_opponents: int = 3) -> int:
    """Return the house level (0-5) with highest ROI."""
    curve = roi_curve(position, landing_prob, n_opponents)
    if not curve:
        return 0
    return max(curve, key=lambda x: x[1])[0]
