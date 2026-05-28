import random
from dataclasses import dataclass, field
from enum import Enum, auto
from typing import Callable, Optional


class CardEffect(Enum):
    ADVANCE_TO = auto()          # move to specific square
    ADVANCE_TO_NEAREST_RR = auto()
    ADVANCE_TO_NEAREST_UTIL = auto()
    GO_BACK = auto()             # go back N spaces
    GO_TO_JAIL = auto()
    COLLECT = auto()             # collect from bank
    PAY = auto()                 # pay to bank
    COLLECT_FROM_EACH = auto()   # collect from each player
    PAY_EACH = auto()            # pay each player
    GOOJF = auto()               # Get Out of Jail Free
    REPAIRS = auto()             # pay per house/hotel


@dataclass
class Card:
    name: str
    effect: CardEffect
    amount: int = 0              # dollars, spaces, or target square
    house_rate: int = 0          # for REPAIRS
    hotel_rate: int = 0          # for REPAIRS
    double_rr_rent: bool = False # for ADVANCE_TO_NEAREST_RR
    collect_if_pass_go: bool = True


CHANCE_CARDS: list[Card] = [
    Card("Advance to Go",                           CardEffect.ADVANCE_TO,          amount=0,  collect_if_pass_go=True),
    Card("Advance to Illinois Avenue",              CardEffect.ADVANCE_TO,          amount=24, collect_if_pass_go=True),
    Card("Advance to St. Charles Place",            CardEffect.ADVANCE_TO,          amount=11, collect_if_pass_go=True),
    Card("Advance to nearest Railroad (×2 rent)",   CardEffect.ADVANCE_TO_NEAREST_RR, double_rr_rent=True),
    Card("Advance to nearest Railroad (×2 rent) 2", CardEffect.ADVANCE_TO_NEAREST_RR, double_rr_rent=True),
    Card("Advance to nearest Utility (10× dice)",   CardEffect.ADVANCE_TO_NEAREST_UTIL),
    Card("Bank pays dividend of $50",               CardEffect.COLLECT,              amount=50),
    Card("Get Out of Jail Free",                    CardEffect.GOOJF),
    Card("Go Back 3 Spaces",                        CardEffect.GO_BACK,              amount=3),
    Card("Go to Jail",                              CardEffect.GO_TO_JAIL),
    Card("Make general repairs ($25/house $100/hotel)", CardEffect.REPAIRS,          house_rate=25,  hotel_rate=100),
    Card("Pay poor tax of $15",                     CardEffect.PAY,                  amount=15),
    Card("Take a trip to Reading Railroad",         CardEffect.ADVANCE_TO,           amount=5,  collect_if_pass_go=True),
    Card("Take a walk on the Boardwalk",            CardEffect.ADVANCE_TO,           amount=39, collect_if_pass_go=False),
    Card("Elected Chairman — pay each player $50",  CardEffect.PAY_EACH,             amount=50),
    Card("Building loan matures — receive $150",    CardEffect.COLLECT,              amount=150),
]

COMMUNITY_CHEST_CARDS: list[Card] = [
    Card("Advance to Go",                           CardEffect.ADVANCE_TO,           amount=0,  collect_if_pass_go=True),
    Card("Bank error in your favor — collect $200", CardEffect.COLLECT,               amount=200),
    Card("Doctor's fees — pay $50",                 CardEffect.PAY,                   amount=50),
    Card("Sale of stock — receive $50",             CardEffect.COLLECT,               amount=50),
    Card("Get Out of Jail Free",                    CardEffect.GOOJF),
    Card("Go to Jail",                              CardEffect.GO_TO_JAIL),
    Card("Grand opera opening — collect $50 from each", CardEffect.COLLECT_FROM_EACH, amount=50),
    Card("Holiday fund matures — receive $100",     CardEffect.COLLECT,               amount=100),
    Card("Income tax refund — collect $20",         CardEffect.COLLECT,               amount=20),
    Card("It is your birthday — collect $10 from each", CardEffect.COLLECT_FROM_EACH, amount=10),
    Card("Life insurance matures — receive $100",   CardEffect.COLLECT,               amount=100),
    Card("Pay hospital fees of $100",               CardEffect.PAY,                   amount=100),
    Card("Pay school fees of $150",                 CardEffect.PAY,                   amount=150),
    Card("Consultancy fee — receive $25",           CardEffect.COLLECT,               amount=25),
    Card("Street repairs — $40/house $115/hotel",   CardEffect.REPAIRS,               house_rate=40, hotel_rate=115),
    Card("Won second prize in beauty contest — $10",CardEffect.COLLECT,               amount=10),
]


class Deck:
    def __init__(self, cards: list[Card], rng: random.Random | None = None):
        self._cards = list(cards)
        self._rng = rng or random.Random()
        self._rng.shuffle(self._cards)
        self._index = 0
        self._goojf_out = 0  # how many GOOJF cards are held by players

    def draw(self) -> Card:
        # Skip GOOJF cards that are held by players
        attempts = 0
        while attempts < len(self._cards):
            card = self._cards[self._index % len(self._cards)]
            self._index += 1
            if card.effect == CardEffect.GOOJF and self._goojf_out > 0:
                # Card is held by a player — skip until returned
                # (In practice GOOJF cards leave the deck until returned)
                continue
            return card
        # Fallback: reshuffle and draw
        self._rng.shuffle(self._cards)
        self._index = 0
        return self._cards[0]

    def take_goojf(self) -> None:
        self._goojf_out += 1

    def return_goojf(self) -> None:
        self._goojf_out = max(0, self._goojf_out - 1)

    def peek_remaining(self) -> list[Card]:
        return self._cards[self._index % len(self._cards):] + self._cards[:self._index % len(self._cards)]
