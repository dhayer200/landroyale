"""
Module 1: Markov Chain model of Monopoly board movement.

State space: 42 states
  0-39:  normal squares (10 = Just Visiting)
  40:    In Jail, turn 1 (just arrived)
  41:    In Jail, turn 2 (didn't roll doubles on turn 1)

Jail mechanics modeled correctly:
  - Turn 1 in jail: roll doubles (1/6) → exit; else → state 41
  - Turn 2 in jail: roll doubles (1/6) → exit; else → state 41 exit forced (pay $50, move)
  - Turn 3 (state 41 non-doubles): player pays $50 and moves normally
  This gives a realistic ~5-7% steady-state probability for Jail.

Chance cards: 9 of 16 change position
Community Chest: 2 of 16 change position
"""

import numpy as np

from engine.board import (
    SQUARE_BY_POS, CHANCE_POSITIONS, COMMUNITY_CHEST_POSITIONS,
    nearest_railroad, nearest_utility
)
from engine.dice import (
    P_DOUBLES, P_NOT_DOUBLES, NOT_DOUBLES_DISTRIBUTION, DOUBLES_DISTRIBUTION
)

JAIL_SQ = 10           # physical board square (Just Visiting / In Jail)
GO_TO_JAIL_SQ = 30
JAIL_TURN1 = 40        # in jail, turn 1
JAIL_TURN2 = 41        # in jail, turn 2 (exit forced after this)
N_STATES = 42


def _chance_targets(from_sq: int) -> dict[int, float]:
    """
    Returns {target_state: probability} for landing on a Chance square.
    9 of 16 cards move the player; 7 stay put.
    """
    p = 1 / 16
    targets: dict[int, float] = {}

    def add(state: int, n: float = 1.0):
        targets[state] = targets.get(state, 0.0) + n * p

    add(0)                              # Advance to Go
    add(24)                             # Illinois Avenue
    add(11)                             # St. Charles Place
    add(nearest_railroad(from_sq))      # nearest RR (card 1)
    add(nearest_railroad(from_sq))      # nearest RR (card 2)
    add(nearest_utility(from_sq))       # nearest Utility
    add(5)                              # Reading Railroad
    add(39)                             # Boardwalk
    add(JAIL_TURN1)                     # Go to Jail
    back3 = (from_sq - 3) % 40
    add(back3)                          # Go Back 3 Spaces
    add(from_sq, 6)                     # 6 non-moving cards (7th is GOOJF, keep position)

    return targets


def _cc_targets(from_sq: int) -> dict[int, float]:
    """Community Chest: 2 of 16 cards move player."""
    p = 1 / 16
    targets: dict[int, float] = {
        0: p,            # Advance to Go
        JAIL_TURN1: p,   # Go to Jail
        from_sq: 14 * p, # 14 stay-put cards
    }
    return targets


def _resolve_and_add(T: np.ndarray, from_state: int, dest_sq: int, weight: float) -> None:
    """Apply Chance/CC card distributions when landing on those squares."""
    if dest_sq == GO_TO_JAIL_SQ:
        T[from_state][JAIL_TURN1] += weight
        return

    if dest_sq in CHANCE_POSITIONS:
        for target, prob in _chance_targets(dest_sq).items():
            if target == GO_TO_JAIL_SQ:
                T[from_state][JAIL_TURN1] += weight * prob
            elif target < N_STATES:
                T[from_state][target] += weight * prob
        return

    if dest_sq in COMMUNITY_CHEST_POSITIONS:
        for target, prob in _cc_targets(dest_sq).items():
            if target < N_STATES:
                T[from_state][target] += weight * prob
        return

    T[from_state][dest_sq] += weight


def _add_move(T: np.ndarray, from_state: int, origin_sq: int, roll: int, weight: float) -> None:
    """Move origin_sq by roll steps, resolve special squares, add to T."""
    dest = (origin_sq + roll) % 40
    _resolve_and_add(T, from_state, dest, weight)


def build_transition_matrix() -> np.ndarray:
    """Build the 42×42 one-turn transition matrix."""
    T = np.zeros((N_STATES, N_STATES))

    for from_state in range(N_STATES):

        # --- In-Jail states ---
        if from_state in (JAIL_TURN1, JAIL_TURN2):
            origin = JAIL_SQ

            # Roll doubles → exit jail, move
            for total, prob in DOUBLES_DISTRIBUTION.items():
                _add_move(T, from_state, origin, total, P_DOUBLES * prob)

            if from_state == JAIL_TURN1:
                # Non-doubles → advance to JAIL_TURN2 (stay in jail)
                T[from_state][JAIL_TURN2] += P_NOT_DOUBLES

            else:
                # JAIL_TURN2 non-doubles: FORCED exit, pay $50, move normally
                for total, prob in NOT_DOUBLES_DISTRIBUTION.items():
                    _add_move(T, from_state, origin, total, P_NOT_DOUBLES * prob)

        # --- Normal squares ---
        else:
            from_sq = from_state

            # Non-doubles (P=5/6): single move
            for total, prob in NOT_DOUBLES_DISTRIBUTION.items():
                _add_move(T, from_state, from_sq, total, P_NOT_DOUBLES * prob)

            # First doubles (P=1/6): move to intermediate, then roll again
            for total1, prob1 in DOUBLES_DISTRIBUTION.items():
                inter_sq = (from_sq + total1) % 40
                w1 = P_DOUBLES * prob1

                # If first doubles lands on Go To Jail → jail
                if inter_sq == GO_TO_JAIL_SQ:
                    T[from_state][JAIL_TURN1] += w1
                    continue

                # Second roll: non-doubles (P=5/6) → move from inter
                for total2, prob2 in NOT_DOUBLES_DISTRIBUTION.items():
                    _add_move(T, from_state, inter_sq, total2, w1 * P_NOT_DOUBLES * prob2)

                # Second roll: doubles → third roll → Go to Jail
                # (Third consecutive doubles = Go to Jail regardless of where)
                T[from_state][JAIL_TURN1] += w1 * P_DOUBLES

    # Normalize rows
    row_sums = T.sum(axis=1, keepdims=True)
    row_sums[row_sums == 0] = 1.0
    T /= row_sums
    return T


def steady_state(T: np.ndarray) -> np.ndarray:
    """Compute steady-state π: π @ T = π, sum(π) = 1."""
    eigenvalues, eigenvectors = np.linalg.eig(T.T)
    idx = np.argmin(np.abs(eigenvalues - 1.0))
    pi = np.real(eigenvectors[:, idx])
    pi = np.abs(pi)
    pi /= pi.sum()
    return pi


def landing_probabilities() -> dict[str, float]:
    """
    Steady-state landing probability per square name.
    Jail combines Just Visiting (sq 10) + JAIL_TURN1 + JAIL_TURN2.
    """
    T = build_transition_matrix()
    pi = steady_state(T)

    result: dict[str, float] = {}
    for i in range(40):
        name = SQUARE_BY_POS[i].name
        result[name] = float(pi[i])

    # Jail combines all three "on square 10" states
    result["Jail (in)"] = float(pi[JAIL_TURN1]) + float(pi[JAIL_TURN2])
    return result


def landing_prob_by_position() -> dict[int, float]:
    """Landing probability keyed by board position (0-39). Jail states folded into pos 10."""
    T = build_transition_matrix()
    pi = steady_state(T)
    probs = {i: float(pi[i]) for i in range(40)}
    probs[10] += float(pi[JAIL_TURN1]) + float(pi[JAIL_TURN2])
    return probs


def ranked_squares() -> list[tuple[str, float]]:
    """Squares sorted by landing probability descending."""
    probs = landing_probabilities()
    return sorted(probs.items(), key=lambda x: x[1], reverse=True)


def square_landing_prob(position: int, pi: np.ndarray | None = None) -> float:
    """Landing probability for a specific board position."""
    if pi is None:
        T = build_transition_matrix()
        pi = steady_state(T)
    prob = float(pi[position])
    if position == JAIL_SQ:
        prob += float(pi[JAIL_TURN1]) + float(pi[JAIL_TURN2])
    return prob
