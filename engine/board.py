from dataclasses import dataclass, field
from enum import Enum, auto
from typing import Optional


class SquareType(Enum):
    GO = auto()
    PROPERTY = auto()
    RAILROAD = auto()
    UTILITY = auto()
    TAX = auto()
    CHANCE = auto()
    COMMUNITY_CHEST = auto()
    GO_TO_JAIL = auto()
    FREE_PARKING = auto()
    JAIL = auto()


class ColorGroup(Enum):
    BROWN = "Brown"
    LIGHT_BLUE = "Light Blue"
    PINK = "Pink"
    ORANGE = "Orange"
    RED = "Red"
    YELLOW = "Yellow"
    GREEN = "Green"
    DARK_BLUE = "Dark Blue"
    RAILROAD = "Railroad"
    UTILITY = "Utility"


@dataclass
class Square:
    position: int
    name: str
    square_type: SquareType
    price: int = 0
    mortgage_value: int = 0
    house_cost: int = 0
    rents: tuple = ()          # (base, 1h, 2h, 3h, 4h, hotel)
    color_group: Optional[ColorGroup] = None
    tax_amount: int = 0        # for TAX squares (Income Tax uses min logic)
    income_tax: bool = False   # Income Tax: pay min(200, 10% of assets)


# 40 squares of the standard US Monopoly board
BOARD: list[Square] = [
    Square(0,  "Go",                    SquareType.GO),
    Square(1,  "Mediterranean Avenue",  SquareType.PROPERTY,  price=60,  mortgage_value=30,  house_cost=50,  rents=(2,10,30,90,160,250),   color_group=ColorGroup.BROWN),
    Square(2,  "Community Chest",       SquareType.COMMUNITY_CHEST),
    Square(3,  "Baltic Avenue",         SquareType.PROPERTY,  price=60,  mortgage_value=30,  house_cost=50,  rents=(4,20,60,180,320,450),   color_group=ColorGroup.BROWN),
    Square(4,  "Income Tax",            SquareType.TAX,       income_tax=True),
    Square(5,  "Reading Railroad",      SquareType.RAILROAD,  price=200, mortgage_value=100),
    Square(6,  "Oriental Avenue",       SquareType.PROPERTY,  price=100, mortgage_value=50,  house_cost=50,  rents=(6,30,90,270,400,550),   color_group=ColorGroup.LIGHT_BLUE),
    Square(7,  "Chance",                SquareType.CHANCE),
    Square(8,  "Vermont Avenue",        SquareType.PROPERTY,  price=100, mortgage_value=50,  house_cost=50,  rents=(6,30,90,270,400,550),   color_group=ColorGroup.LIGHT_BLUE),
    Square(9,  "Connecticut Avenue",    SquareType.PROPERTY,  price=120, mortgage_value=60,  house_cost=50,  rents=(8,40,100,300,450,600),  color_group=ColorGroup.LIGHT_BLUE),
    Square(10, "Jail",                  SquareType.JAIL),
    Square(11, "St. Charles Place",     SquareType.PROPERTY,  price=140, mortgage_value=70,  house_cost=100, rents=(10,50,150,450,625,750), color_group=ColorGroup.PINK),
    Square(12, "Electric Company",      SquareType.UTILITY,   price=150, mortgage_value=75),
    Square(13, "States Avenue",         SquareType.PROPERTY,  price=140, mortgage_value=70,  house_cost=100, rents=(10,50,150,450,625,750), color_group=ColorGroup.PINK),
    Square(14, "Virginia Avenue",       SquareType.PROPERTY,  price=160, mortgage_value=80,  house_cost=100, rents=(12,60,180,500,700,900), color_group=ColorGroup.PINK),
    Square(15, "Pennsylvania Railroad", SquareType.RAILROAD,  price=200, mortgage_value=100),
    Square(16, "St. James Place",       SquareType.PROPERTY,  price=180, mortgage_value=90,  house_cost=100, rents=(14,70,200,550,750,950), color_group=ColorGroup.ORANGE),
    Square(17, "Community Chest",       SquareType.COMMUNITY_CHEST),
    Square(18, "Tennessee Avenue",      SquareType.PROPERTY,  price=180, mortgage_value=90,  house_cost=100, rents=(14,70,200,550,750,950), color_group=ColorGroup.ORANGE),
    Square(19, "New York Avenue",       SquareType.PROPERTY,  price=200, mortgage_value=100, house_cost=100, rents=(16,80,220,600,800,1000),color_group=ColorGroup.ORANGE),
    Square(20, "Free Parking",          SquareType.FREE_PARKING),
    Square(21, "Kentucky Avenue",       SquareType.PROPERTY,  price=220, mortgage_value=110, house_cost=150, rents=(18,90,250,700,875,1050),color_group=ColorGroup.RED),
    Square(22, "Chance",                SquareType.CHANCE),
    Square(23, "Indiana Avenue",        SquareType.PROPERTY,  price=220, mortgage_value=110, house_cost=150, rents=(18,90,250,700,875,1050),color_group=ColorGroup.RED),
    Square(24, "Illinois Avenue",       SquareType.PROPERTY,  price=240, mortgage_value=120, house_cost=150, rents=(20,100,300,750,925,1100),color_group=ColorGroup.RED),
    Square(25, "B&O Railroad",          SquareType.RAILROAD,  price=200, mortgage_value=100),
    Square(26, "Atlantic Avenue",       SquareType.PROPERTY,  price=260, mortgage_value=130, house_cost=150, rents=(22,110,330,800,975,1150),color_group=ColorGroup.YELLOW),
    Square(27, "Ventnor Avenue",        SquareType.PROPERTY,  price=260, mortgage_value=130, house_cost=150, rents=(22,110,330,800,975,1150),color_group=ColorGroup.YELLOW),
    Square(28, "Water Works",           SquareType.UTILITY,   price=150, mortgage_value=75),
    Square(29, "Marvin Gardens",        SquareType.PROPERTY,  price=280, mortgage_value=140, house_cost=150, rents=(24,120,360,850,1025,1200),color_group=ColorGroup.YELLOW),
    Square(30, "Go To Jail",            SquareType.GO_TO_JAIL),
    Square(31, "Pacific Avenue",        SquareType.PROPERTY,  price=300, mortgage_value=150, house_cost=200, rents=(26,130,390,900,1100,1275),color_group=ColorGroup.GREEN),
    Square(32, "North Carolina Avenue", SquareType.PROPERTY,  price=300, mortgage_value=150, house_cost=200, rents=(26,130,390,900,1100,1275),color_group=ColorGroup.GREEN),
    Square(33, "Community Chest",       SquareType.COMMUNITY_CHEST),
    Square(34, "Pennsylvania Avenue",   SquareType.PROPERTY,  price=320, mortgage_value=160, house_cost=200, rents=(28,150,450,1000,1200,1400),color_group=ColorGroup.GREEN),
    Square(35, "Short Line Railroad",   SquareType.RAILROAD,  price=200, mortgage_value=100),
    Square(36, "Chance",                SquareType.CHANCE),
    Square(37, "Park Place",            SquareType.PROPERTY,  price=350, mortgage_value=175, house_cost=200, rents=(35,175,500,1100,1300,1500),color_group=ColorGroup.DARK_BLUE),
    Square(38, "Luxury Tax",            SquareType.TAX,       tax_amount=100),
    Square(39, "Boardwalk",             SquareType.PROPERTY,  price=400, mortgage_value=200, house_cost=200, rents=(50,200,600,1400,1700,2000),color_group=ColorGroup.DARK_BLUE),
]

# Position lookup
SQUARE_BY_POS: dict[int, Square] = {s.position: s for s in BOARD}

# Color group → list of property positions
COLOR_GROUP_POSITIONS: dict[ColorGroup, list[int]] = {}
for sq in BOARD:
    if sq.color_group and sq.square_type in (SquareType.PROPERTY, SquareType.RAILROAD, SquareType.UTILITY):
        COLOR_GROUP_POSITIONS.setdefault(sq.color_group, []).append(sq.position)

# Railroad positions
RAILROAD_POSITIONS = [5, 15, 25, 35]

# Utility positions
UTILITY_POSITIONS = [12, 28]

# Chance positions
CHANCE_POSITIONS = [7, 22, 36]

# Community Chest positions
COMMUNITY_CHEST_POSITIONS = [2, 17, 33]

# Number of properties per color group (for monopoly check)
GROUP_SIZE: dict[ColorGroup, int] = {g: len(p) for g, p in COLOR_GROUP_POSITIONS.items()}

# Bank supply
TOTAL_HOUSES = 32
TOTAL_HOTELS = 12


@dataclass
class BankSupply:
    houses: int = TOTAL_HOUSES
    hotels: int = TOTAL_HOTELS


def railroad_rent(owned_count: int) -> int:
    return {1: 25, 2: 50, 3: 100, 4: 200}.get(owned_count, 25)


def utility_rent(owned_count: int, dice_roll: int) -> int:
    multiplier = 10 if owned_count == 2 else 4
    return multiplier * dice_roll


def nearest_railroad(position: int) -> int:
    for rr in sorted(RAILROAD_POSITIONS):
        if rr > position:
            return rr
    return RAILROAD_POSITIONS[0]  # wrap around


def nearest_utility(position: int) -> int:
    for ut in sorted(UTILITY_POSITIONS):
        if ut > position:
            return ut
    return UTILITY_POSITIONS[0]
