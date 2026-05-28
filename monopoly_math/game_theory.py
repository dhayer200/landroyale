"""
Module 4: Auction theory + trade evaluation.

Auctions: Open ascending (not Vickrey sealed-bid).
  The bot uses its true private valuation as a CEILING — never bids above it.
  Valuation accounts for cashflow, monopoly completion, blocking, liquidity, game phase.

Trades: Evaluated via win-probability delta, not just EV delta.
  Accept only if: my_win_delta - opponent_win_delta > threshold
  AND post-trade liquidity is safe.
"""

from dataclasses import dataclass
from typing import Optional

from engine.board import (
    SQUARE_BY_POS, COLOR_GROUP_POSITIONS, RAILROAD_POSITIONS, UTILITY_POSITIONS,
    SquareType, railroad_rent
)
from engine.state import GameState, PlayerState
from monopoly_math.valuation import PropertyValue, cashflow_value, monopoly_completion_value


# --- Game Phase ---

def detect_phase(state: GameState) -> str:
    """
    Returns 'acquisition', 'development', or 'endgame'.
    Phase drives jail strategy, building urgency, and trade threshold.
    """
    monopoly_count = 0
    developed_count = 0

    for player in state.active_players():
        from engine.board import GROUP_SIZE, ColorGroup
        for group in ColorGroup:
            from engine.board import COLOR_GROUP_POSITIONS as CGP
            gpos = CGP.get(group, [])
            if gpos and all(p in player.properties for p in gpos):
                monopoly_count += 1
                if any(player.properties.get(p, 0) >= 3 for p in gpos):
                    developed_count += 1

    if monopoly_count == 0:
        return 'acquisition'
    if developed_count < monopoly_count:
        return 'development'
    return 'endgame'


# --- Auction Valuation ---

@dataclass
class AuctionValuation:
    cashflow: float
    monopoly_completion: float
    blocking: float
    housing_pressure: float
    liquidity_penalty: float
    game_phase_adjustment: float
    ceiling: float  # max bid


def auction_ceiling(
    position: int,
    player: PlayerState,
    state: GameState,
    landing_probs: dict[int, float],
    property_values: dict[int, PropertyValue],
    n_opponents: int = 3,
) -> AuctionValuation:
    """
    Compute the maximum rational bid for a property at auction.
    ceiling = cashflow_value + monopoly_completion + blocking - liquidity_penalty
    Adjusted for game phase, opponent cash, and housing supply.
    """
    sq = SQUARE_BY_POS[position]
    pv = property_values.get(position)

    if pv is None:
        return AuctionValuation(0, 0, 0, 0, 0, 0, ceiling=0)

    # cashflow_value is a per-turn rate; scale to NPV over a game horizon so
    # it's comparable to the other NPV components and to the purchase price.
    CASHFLOW_HORIZON = 80
    cf = pv.cashflow_value * CASHFLOW_HORIZON

    # Discount monopoly_completion_value by the fraction of the group already held.
    # If we own 0 of 3 group properties, the monopoly may never materialize — only
    # credit a portion of the completion value proportional to how far along we are.
    mc_full = pv.monopoly_completion_value
    if sq.color_group is not None:
        from engine.board import COLOR_GROUP_POSITIONS
        gpos = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
        group_size = max(len(gpos), 1)
        # properties we'd own after buying this one
        owned_after = sum(1 for p in gpos if p in player.properties) + 1
        group_completion_fraction = owned_after / group_size
        mc = mc_full * group_completion_fraction
    else:
        mc = mc_full

    bv = pv.blocking_value
    hp = pv.housing_pressure_value

    # Liquidity penalty: if bidding would leave us cash-poor, discount the bid
    post_bid_cash_ratio = (player.cash - sq.price) / max(player.cash, 1)
    liq_penalty = max(0, -post_bid_cash_ratio * sq.price * 0.3)

    # Game phase adjustment
    phase = detect_phase(state)
    phase_adj = 0.0
    if phase == 'acquisition':
        phase_adj = mc * 0.2  # acquisition phase: monopoly completion more urgent
    elif phase == 'endgame':
        phase_adj = -bv * 0.3  # endgame: blocking less valuable (game nearly decided)

    # Opponent cash adjustment: if opponents are broke, blocking value drops
    avg_opponent_cash = (
        sum(p.cash for p in state.active_players() if p.player_id != player.player_id)
        / max(n_opponents, 1)
    )
    if avg_opponent_cash < 200:
        bv *= 0.5  # opponents can't buy anyway

    ceiling_val = cf + mc + bv + hp - liq_penalty + phase_adj

    # Hard cap: never bid above face value (rational ceiling — overbidding at auction
    # destroys liquidity and exposes Elizabeth to card events while opponent keeps cash)
    ceiling_val = min(ceiling_val, float(sq.price))
    # Never bid more than available cash minus a reserve for card events
    AUCTION_CASH_RESERVE = 400
    ceiling_val = min(ceiling_val, max(0, player.cash - AUCTION_CASH_RESERVE))
    ceiling_val = max(0, ceiling_val)

    return AuctionValuation(
        cashflow=cf,
        monopoly_completion=mc,
        blocking=bv,
        housing_pressure=hp,
        liquidity_penalty=liq_penalty,
        game_phase_adjustment=phase_adj,
        ceiling=ceiling_val,
    )


def suggested_bid(
    valuation: AuctionValuation,
    current_high: int,
    increment: int = 10,
) -> int:
    """
    Return next bid or 0 to pass.
    Never exceeds ceiling. Bids in increments.
    """
    next_bid = current_high + increment
    if next_bid > valuation.ceiling:
        return 0  # pass
    return next_bid


# --- GOOJF Card Valuation ---

def goojf_value(
    player: PlayerState,
    state: GameState,
    landing_probs: dict[int, float],
) -> float:
    """
    Estimated value of holding a GOOJF card.
    = P(landing on high-rent square before rolling doubles) × avg expected rent.
    Higher in endgame when board is developed.
    """
    phase = detect_phase(state)

    # Expected rent per landing in current board state
    total_expected_rent = 0.0
    total_prob = 0.0
    for player_other in state.active_players():
        if player_other.player_id == player.player_id:
            continue
        for pos, houses in player_other.properties.items():
            sq = SQUARE_BY_POS[pos]
            if pos in player_other.mortgaged:
                continue
            prob = landing_probs.get(pos, 0.0)
            if sq.square_type == SquareType.PROPERTY and sq.rents:
                rent = sq.rents[min(houses, 5)]
                total_expected_rent += prob * rent
                total_prob += prob
            elif sq.square_type == SquareType.RAILROAD:
                count = player_other.railroad_count(RAILROAD_POSITIONS)
                total_expected_rent += prob * railroad_rent(count)
                total_prob += prob

    avg_rent_per_turn = total_expected_rent if total_expected_rent > 0 else 50

    # Jail is worth more in endgame (3 turns safe)
    turns_safe = 3
    phase_multiplier = 1.0 if phase == 'endgame' else 0.5

    return avg_rent_per_turn * turns_safe * phase_multiplier


# --- Trade Evaluation ---

@dataclass
class TradeEvaluation:
    my_cashflow_delta: float
    opponent_cashflow_delta: float
    my_win_delta: float           # estimated (positive = good for me)
    opponent_win_delta: float
    net_advantage: float          # my_win_delta - opponent_win_delta
    post_trade_liquidity_safe: bool
    recommendation: str           # 'accept', 'reject', 'counter'


def evaluate_trade_offer(
    offer: dict,
    my_player: PlayerState,
    state: GameState,
    landing_probs: dict[int, float],
    property_values: dict[int, PropertyValue],
    liquidity_model,              # callable(player, state) -> float (bankruptcy risk)
    acceptance_threshold: float = 0.0,
) -> TradeEvaluation:
    """
    Evaluate incoming trade offer from the receiver's perspective.

    offer = {
        'give_props': [positions I receive],
        'recv_props': [positions I give up],
        'give_cash': cash I receive,
        'recv_cash': cash I pay,
        'give_goojf': int,
        'recv_goojf': int,
    }
    """
    give_props = offer.get('give_props', [])   # properties I receive
    recv_props = offer.get('recv_props', [])   # properties I give up
    give_cash = offer.get('give_cash', 0)
    recv_cash = offer.get('recv_cash', 0)
    give_goojf = offer.get('give_goojf', 0)
    recv_goojf = offer.get('recv_goojf', 0)

    # My cashflow change
    gain_cf = sum(property_values[p].cashflow_value for p in give_props if p in property_values)
    loss_cf = sum(property_values[p].cashflow_value for p in recv_props if p in property_values)
    my_cashflow_delta = gain_cf - loss_cf + (give_cash - recv_cash) * 0.01  # cash earns ~1% per game

    # Opponent's cashflow change (mirror)
    opponent_cashflow_delta = loss_cf - gain_cf + (recv_cash - give_cash) * 0.01

    # Win probability delta: crude estimate based on monopoly completion
    my_win_delta = 0.0
    opp_win_delta = 0.0

    # Check if trade completes a monopoly for me
    my_current_props = set(my_player.properties.keys())
    my_after = (my_current_props | set(give_props)) - set(recv_props)

    from engine.board import ColorGroup, COLOR_GROUP_POSITIONS
    for group in ColorGroup:
        gpos = set(COLOR_GROUP_POSITIONS.get(group, []))
        if not gpos:
            continue
        had_before = gpos.issubset(my_current_props)
        has_after = gpos.issubset(my_after)
        if has_after and not had_before:
            my_win_delta += 0.15  # completing a monopoly boosts win prob ~15%
        elif had_before and not has_after:
            my_win_delta -= 0.20  # losing a monopoly hurts

    # Opponent's monopoly changes
    other_players = [p for p in state.active_players() if p.player_id != my_player.player_id]
    if other_players:
        opponent = other_players[0]  # assuming 1v1 trade
        opp_current = set(opponent.properties.keys())
        opp_after = (opp_current | set(recv_props)) - set(give_props)
        for group in ColorGroup:
            gpos = set(COLOR_GROUP_POSITIONS.get(group, []))
            if not gpos:
                continue
            had_before = gpos.issubset(opp_current)
            has_after = gpos.issubset(opp_after)
            if has_after and not had_before:
                opp_win_delta += 0.15
            elif had_before and not has_after:
                opp_win_delta -= 0.20

    net_advantage = my_win_delta - opp_win_delta + my_cashflow_delta * 0.001

    # Liquidity check
    simulated_cash = my_player.cash + give_cash - recv_cash
    post_liquid = simulated_cash > 0 and liquidity_model(my_player, state) < 0.10

    if net_advantage > acceptance_threshold and post_liquid:
        rec = 'accept'
    elif net_advantage > -0.05 and post_liquid:
        rec = 'counter'
    else:
        rec = 'reject'

    return TradeEvaluation(
        my_cashflow_delta=my_cashflow_delta,
        opponent_cashflow_delta=opponent_cashflow_delta,
        my_win_delta=my_win_delta,
        opponent_win_delta=opp_win_delta,
        net_advantage=net_advantage,
        post_trade_liquidity_safe=post_liquid,
        recommendation=rec,
    )


def blocking_priority(
    state: GameState,
    player: PlayerState,
    property_values: dict[int, PropertyValue],
) -> list[tuple[int, float]]:
    """
    Rank properties by how critical they are to block an opponent's monopoly.
    Returns [(position, blocking_score), ...] sorted descending.
    """
    results = []
    for pos, pv in property_values.items():
        if pos in player.properties:
            continue  # already own it
        if pv.blocking_value > 0:
            results.append((pos, pv.blocking_value))
    return sorted(results, key=lambda x: x[1], reverse=True)
