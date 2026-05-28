"""
State evaluation function — scores a game state from one player's perspective.

Used by Elizabeth's decision rules and (later) Monte Carlo rollouts.
Score is in arbitrary units; only relative ordering matters.
"""

from engine.board import SQUARE_BY_POS, COLOR_GROUP_POSITIONS, ColorGroup, SquareType, RAILROAD_POSITIONS
from engine.state import GameState, PlayerState
from monopoly_math.markov import landing_prob_by_position
from monopoly_math.stopping import bankruptcy_risk, board_danger_index, mortgageable_value
from monopoly_math.housing import housing_pressure_value, house_lock_possible
from monopoly_math.game_theory import detect_phase, goojf_value

# Cached landing probs (computed once per process)
_cached_probs: dict[int, float] | None = None


def get_landing_probs() -> dict[int, float]:
    global _cached_probs
    if _cached_probs is None:
        _cached_probs = landing_prob_by_position()
    return _cached_probs


def evaluate(player: PlayerState, state: GameState) -> float:
    """
    Score the current game state from player's perspective.
    Higher = better for player.

    Components:
      + cash_score
      + property_score (multi-component)
      + monopoly_bonus
      + liquidity_safety
      + housing_leverage
      + jail_value (phase-aware)
      + goojf_value
      - opponent_threat
    """
    landing_probs = get_landing_probs()
    phase = detect_phase(state)
    n_opponents = len(state.active_players()) - 1

    # --- Cash ---
    cash_score = player.cash * 0.8  # discount: cash matters but properties win games

    # --- Properties ---
    property_score = 0.0
    for pos, houses in player.properties.items():
        sq = SQUARE_BY_POS[pos]
        prob = landing_probs.get(pos, 0.0)
        visits = prob * n_opponents

        if sq.square_type == SquareType.PROPERTY and sq.rents:
            if houses == 0:
                has_mono = _has_monopoly(player, sq)
                rent = sq.rents[0] * (2 if has_mono else 1)
            else:
                rent = sq.rents[min(houses, 5)]
            property_score += visits * rent * 20  # weight: 20 turns of income

        elif sq.square_type == SquareType.RAILROAD:
            from engine.board import railroad_rent
            count = player.railroad_count(RAILROAD_POSITIONS)
            property_score += visits * railroad_rent(count) * 20

        # Mortgage penalty
        if pos in player.mortgaged:
            property_score *= 0.5

    # --- Monopoly bonus ---
    monopoly_bonus = 0.0
    for group in ColorGroup:
        gpos = COLOR_GROUP_POSITIONS.get(group, [])
        if gpos and all(p in player.properties for p in gpos):
            avg_house = sum(player.properties.get(p, 0) for p in gpos) / len(gpos)
            monopoly_bonus += 300 + avg_house * 100  # base + development

    # --- Liquidity safety ---
    risk = bankruptcy_risk(player, state, landing_probs)
    liquidity_safety = (1 - risk) * 200  # 200 points for being safe

    # --- Housing leverage ---
    housing_lev = 0.0
    if house_lock_possible(player, state):
        housing_lev = housing_pressure_value(player, state, landing_probs) * 0.1

    # --- Jail value (phase-aware) ---
    jail_val = 0.0
    if player.in_jail:
        if phase == 'acquisition':
            jail_val = -100  # want to be out buying properties
        elif phase == 'endgame':
            danger = board_danger_index(player, state, landing_probs)
            jail_val = danger * 2  # jail is safe haven proportional to danger

    # --- GOOJF card value ---
    goojf_val = player.goojf_cards * goojf_value(player, state, landing_probs)

    # --- Opponent threat (negative) ---
    opponent_threat = 0.0
    for other in state.active_players():
        if other.player_id == player.player_id:
            continue
        for pos, houses in other.properties.items():
            if pos in other.mortgaged:
                continue
            sq = SQUARE_BY_POS[pos]
            prob = landing_probs.get(pos, 0.0)

            if sq.square_type == SquareType.PROPERTY and sq.rents:
                has_mono = _has_monopoly(other, sq)
                if houses == 0:
                    rent = sq.rents[0] * (2 if has_mono else 1)
                else:
                    rent = sq.rents[min(houses, 5)]
                opponent_threat += prob * rent * 15

            elif sq.square_type == SquareType.RAILROAD:
                from engine.board import railroad_rent
                count = other.railroad_count(RAILROAD_POSITIONS)
                opponent_threat += prob * railroad_rent(count) * 15

    total = (
        cash_score
        + property_score
        + monopoly_bonus
        + liquidity_safety
        + housing_lev
        + jail_val
        + goojf_val
        - opponent_threat
    )
    return total


def _has_monopoly(player: PlayerState, sq) -> bool:
    if sq.color_group is None:
        return False
    gpos = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
    return bool(gpos) and all(p in player.properties for p in gpos)


def win_probability_estimate(player: PlayerState, state: GameState) -> float:
    """
    Estimate player's win probability based on relative evaluation scores.
    Returns value in [0, 1].
    """
    active = state.active_players()
    if len(active) == 1:
        return 1.0 if active[0].player_id == player.player_id else 0.0

    scores = {}
    for p in active:
        scores[p.player_id] = evaluate(p, state)

    my_score = scores.get(player.player_id, 0)
    total = sum(max(s, 0) for s in scores.values())
    if total <= 0:
        return 1.0 / len(active)
    return max(0, my_score) / total
