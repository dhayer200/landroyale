import random
from dataclasses import dataclass


@dataclass
class DiceResult:
    die1: int
    die2: int
    is_doubles: bool
    total: int


def roll_dice(rng: random.Random | None = None) -> DiceResult:
    r = rng or random
    d1 = r.randint(1, 6)
    d2 = r.randint(1, 6)
    return DiceResult(die1=d1, die2=d2, is_doubles=(d1 == d2), total=d1 + d2)


# Precompute 2d6 probability distribution for Markov chain
DICE_DISTRIBUTION: dict[int, float] = {}
for _d1 in range(1, 7):
    for _d2 in range(1, 7):
        _total = _d1 + _d2
        DICE_DISTRIBUTION[_total] = DICE_DISTRIBUTION.get(_total, 0) + 1 / 36

# P(doubles) = 1/6 per roll
P_DOUBLES = 1 / 6
P_NOT_DOUBLES = 5 / 6

# Conditional distribution of sum given doubles: each even sum 2,4,6,8,10,12 equally likely (1/6)
DOUBLES_DISTRIBUTION: dict[int, float] = {2*i: 1/6 for i in range(1, 7)}

# Conditional distribution of sum given not doubles
NOT_DOUBLES_DISTRIBUTION: dict[int, float] = {}
for _d1 in range(1, 7):
    for _d2 in range(1, 7):
        if _d1 != _d2:
            _total = _d1 + _d2
            NOT_DOUBLES_DISTRIBUTION[_total] = NOT_DOUBLES_DISTRIBUTION.get(_total, 0) + 1 / 30
