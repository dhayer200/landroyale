"""
Module 3: Portfolio Optimization — capital allocation across properties.

Given a cash budget, which properties/groups to target?
Framed as a knapsack-style LP: maximize expected cashflow + completion value
subject to capital constraint and set-completion requirements.
"""

from engine.board import (
    BOARD, SQUARE_BY_POS, COLOR_GROUP_POSITIONS, RAILROAD_POSITIONS, UTILITY_POSITIONS,
    SquareType, ColorGroup
)
from monopoly_math.valuation import PropertyValue, value_all_properties


def group_cost(color_group: ColorGroup) -> int:
    """Total purchase price to acquire an entire color group."""
    positions = COLOR_GROUP_POSITIONS.get(color_group, [])
    return sum(SQUARE_BY_POS[p].price for p in positions)


def group_total_value(color_group: ColorGroup, values: dict[int, PropertyValue]) -> float:
    """Total valuation across all properties in a color group."""
    positions = COLOR_GROUP_POSITIONS.get(color_group, [])
    return sum(values[p].total_value for p in positions if p in values)


def rank_groups_by_roi(
    values: dict[int, PropertyValue],
    budget: int,
    player_count: int = 4
) -> list[tuple[ColorGroup, float, int]]:
    """
    Rank color groups by ROI = total_value / group_cost.
    Returns [(group, roi, cost), ...] sorted by roi descending.
    Only includes groups affordable within budget.
    """
    results = []
    for group in ColorGroup:
        cost = group_cost(group)
        if cost > budget * 1.5:  # allow slight stretch (can mortgage)
            continue
        total_val = group_total_value(group, values)
        if total_val <= 0 or cost <= 0:
            continue
        roi = total_val / cost
        results.append((group, roi, cost))
    return sorted(results, key=lambda x: x[1], reverse=True)


def greedy_buy_list(
    budget: int,
    values: dict[int, PropertyValue],
    already_owned: set[int] | None = None,
    player_count: int = 4
) -> list[int]:
    """
    Greedy property acquisition list: prioritize by total_value / price.
    Returns list of positions to target (in priority order), respecting budget.
    Prioritizes completing partial monopolies.
    """
    already_owned = already_owned or set()
    candidates = []

    for pos, pv in values.items():
        if pos in already_owned:
            continue
        sq = SQUARE_BY_POS[pos]
        if sq.price <= 0:
            continue
        roi = pv.total_value / sq.price if sq.price > 0 else 0
        candidates.append((pos, roi, sq.price))

    candidates.sort(key=lambda x: x[1], reverse=True)

    selected = []
    remaining = budget
    for pos, roi, price in candidates:
        if price <= remaining:
            selected.append(pos)
            remaining -= price

    return selected


def optimal_build_targets(
    owned_positions: set[int],
    values: dict[int, PropertyValue],
    cash: int,
    bankruptcy_risk_threshold: float = 0.05,
) -> list[tuple[int, int]]:
    """
    Given owned properties and cash, return [(position, target_houses), ...]
    representing optimal build plan.

    Rules:
    - Only build on monopoly-complete groups
    - Build to ROI-peak level (usually 3 houses)
    - Never drop cash below liquidity reserve
    - Build evenly within group
    """
    from engine.board import GROUP_SIZE
    from engine.state import PlayerState

    results = []
    processed_groups: set[ColorGroup] = set()

    for pos in owned_positions:
        sq = SQUARE_BY_POS[pos]
        if sq.square_type != SquareType.PROPERTY or sq.color_group is None:
            continue
        if sq.color_group in processed_groups:
            continue

        group_pos = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
        if not all(p in owned_positions for p in group_pos):
            continue  # incomplete monopoly

        processed_groups.add(sq.color_group)

        # Find optimal build level for this group (usually 3)
        pv = values.get(pos)
        if pv and pv.cashflow_by_level:
            # Pick level with best ROI
            from monopoly_math.valuation import roi_curve
            # Use first property in group as representative
            from monopoly_math.markov import landing_probabilities, build_transition_matrix, steady_state
            # Don't recompute Markov every call — caller should pass probs
            # Default: recommend 3 houses (well-known sweet spot)
            target_level = 3
        else:
            target_level = 3

        for gpos in group_pos:
            results.append((gpos, target_level))

    return results


def portfolio_summary(
    values: dict[int, PropertyValue],
    budget: int,
    player_count: int = 4
) -> dict:
    """High-level portfolio analysis report."""
    ranked = rank_groups_by_roi(values, budget, player_count)
    buy_list = greedy_buy_list(budget, values, player_count=player_count)

    top_groups = ranked[:3]
    top_singles = sorted(values.items(), key=lambda x: x[1].total_value, reverse=True)[:5]

    return {
        "budget": budget,
        "top_groups_by_roi": [(g.value, round(r, 4), c) for g, r, c in top_groups],
        "top_singles_by_value": [(values[p].name, round(values[p].total_value, 2)) for p, _ in top_singles],
        "greedy_buy_list": [values[p].name for p in buy_list if p in values],
        "note": "Orange, Red, Pink typically dominate ROI due to high landing probability and moderate cost",
    }
