from engine.board import (
    SQUARE_BY_POS, COLOR_GROUP_POSITIONS, RAILROAD_POSITIONS, UTILITY_POSITIONS,
    SquareType, railroad_rent, utility_rent, nearest_railroad, nearest_utility
)
from engine.state import GameState, PlayerState
from engine.cards import CardEffect, Card  # noqa: F401


JAIL_POSITION = 10
GO_POSITION = 0
GO_SALARY = 200
JAIL_FINE = 50
MAX_JAIL_TURNS = 3
UNMORTGAGE_RATE = 1.10  # pay 110% to unmortgage


# --- Movement ---

def move_player(state: GameState, player: PlayerState, steps: int) -> list[str]:
    """Move player by steps, collect Go salary if passing. Returns event log."""
    events = []
    old_pos = player.position
    new_pos = (old_pos + steps) % 40

    # Check if passing Go (but not landing on Go from Go To Jail — that doesn't pay)
    if new_pos < old_pos or (old_pos == 0 and steps > 0):
        if not (old_pos == 30):  # Go To Jail doesn't pay
            player.cash += GO_SALARY
            events.append(f"{player.name} collects ${GO_SALARY} passing Go")

    player.position = new_pos
    events.append(f"{player.name} moves to {SQUARE_BY_POS[new_pos].name} (pos {new_pos})")
    return events


def send_to_jail(player: PlayerState) -> list[str]:
    player.position = JAIL_POSITION
    player.in_jail = True
    player.jail_turns = 0
    player.consecutive_doubles = 0
    return [f"{player.name} sent to Jail"]


def teleport_to(state: GameState, player: PlayerState, target: int, collect_go: bool = True) -> list[str]:
    """Teleport player to target square, optionally collecting Go salary."""
    events = []
    old_pos = player.position
    if collect_go and target < old_pos:
        player.cash += GO_SALARY
        events.append(f"{player.name} collects ${GO_SALARY} passing Go")
    player.position = target
    events.append(f"{player.name} teleported to {SQUARE_BY_POS[target].name}")
    return events


# --- Rent Calculation ---

def calculate_rent(state: GameState, player: PlayerState, dice_total: int = 0) -> int:
    """Calculate rent owed by player at current position. Returns 0 if no rent due."""
    sq = SQUARE_BY_POS[player.position]
    owner = state.owner_of(player.position)

    if owner is None or owner.player_id == player.player_id:
        return 0
    if player.position in owner.mortgaged:
        return 0

    if sq.square_type == SquareType.RAILROAD:
        count = owner.railroad_count(RAILROAD_POSITIONS)
        return railroad_rent(count)

    if sq.square_type == SquareType.UTILITY:
        count = owner.utility_count(UTILITY_POSITIONS)
        return utility_rent(count, dice_total)

    if sq.square_type == SquareType.PROPERTY:
        houses = owner.properties.get(player.position, 0)
        base_rent = sq.rents[0]
        if houses == 0:
            if sq.color_group is not None:
                group_pos = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
                if owner.owns_monopoly(sq.color_group, group_pos):
                    return base_rent * 2
            return base_rent
        return sq.rents[min(houses, 5)]

    return 0


def collect_rent(state: GameState, payer: PlayerState, owner: PlayerState, amount: int) -> list[str]:
    """Transfer rent. Handles partial payment (payer goes bankrupt)."""
    events = []
    actual = min(amount, payer.cash)  # simplified: assume player has liquidated already
    payer.cash -= actual
    owner.cash += actual
    events.append(f"{payer.name} pays ${actual} rent to {owner.name}")
    return events


# --- Building ---

def can_build_house(state: GameState, player: PlayerState, position: int) -> tuple[bool, str]:
    sq = SQUARE_BY_POS[position]
    if sq.square_type != SquareType.PROPERTY:
        return False, "Not a property"
    if state.ownership.get(position) != player.player_id:
        return False, "Don't own it"
    if position in player.mortgaged:
        return False, "Property is mortgaged"

    if sq.color_group is None:
        return False, "No color group"
    group_pos = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
    if not player.owns_monopoly(sq.color_group, group_pos):
        return False, "No monopoly"
    if any(p in player.mortgaged for p in group_pos):
        return False, "Group has mortgaged property"

    current = player.properties.get(position, 0)
    if current >= 5:
        return False, "Already has hotel"

    # Even building rule: can't build here if any group property has fewer houses
    min_houses = min(player.properties.get(p, 0) for p in group_pos)
    if current > min_houses:
        return False, "Must build evenly"

    # Supply check
    if current == 4:  # building hotel
        if state.bank.hotels < 1:
            return False, "No hotels in bank"
    else:
        if state.bank.houses < 1:
            return False, "No houses in bank"

    if player.cash < sq.house_cost:
        return False, "Insufficient cash"

    return True, "OK"


def build_house(state: GameState, player: PlayerState, position: int) -> list[str]:
    ok, reason = can_build_house(state, player, position)
    if not ok:
        return [f"Cannot build: {reason}"]

    sq = SQUARE_BY_POS[position]
    current = player.properties.get(position, 0)
    player.cash -= sq.house_cost
    player.properties[position] = current + 1

    if current == 4:  # hotel
        state.bank.hotels -= 1
        state.bank.houses += 4  # 4 houses returned when building hotel
        return [f"{player.name} builds hotel on {sq.name}"]
    else:
        state.bank.houses -= 1
        return [f"{player.name} builds house #{current+1} on {sq.name}"]


def can_sell_house(state: GameState, player: PlayerState, position: int) -> tuple[bool, str]:
    current = player.properties.get(position, 0)
    if current == 0:
        return False, "No buildings to sell"

    sq = SQUARE_BY_POS[position]
    if sq.color_group is None:
        return False, "No color group"
    group_pos = COLOR_GROUP_POSITIONS.get(sq.color_group, [])
    max_houses = max(player.properties.get(p, 0) for p in group_pos)

    if current < max_houses:
        return False, "Must sell evenly"

    if current == 5:  # selling hotel
        houses_needed = 4
        if state.bank.houses < houses_needed:
            return False, "Insufficient house supply to break hotel"

    return True, "OK"


def sell_house(state: GameState, player: PlayerState, position: int) -> list[str]:
    ok, reason = can_sell_house(state, player, position)
    if not ok:
        return [f"Cannot sell: {reason}"]

    sq = SQUARE_BY_POS[position]
    current = player.properties.get(position, 0)
    player.cash += sq.house_cost // 2

    if current == 5:  # selling hotel
        state.bank.hotels += 1
        state.bank.houses -= 4
        player.properties[position] = 4
        return [f"{player.name} sells hotel on {sq.name} for ${sq.house_cost//2}"]
    else:
        state.bank.houses += 1
        player.properties[position] = current - 1
        return [f"{player.name} sells house on {sq.name} for ${sq.house_cost//2}"]


# --- Mortgage ---

def mortgage_property(state: GameState, player: PlayerState, position: int) -> list[str]:
    sq = SQUARE_BY_POS[position]
    if state.ownership.get(position) != player.player_id:
        return ["Don't own this property"]
    if position in player.mortgaged:
        return ["Already mortgaged"]
    if player.properties.get(position, 0) > 0:
        return ["Must sell all buildings first"]

    player.mortgaged.add(position)
    player.cash += sq.mortgage_value
    return [f"{player.name} mortgages {sq.name} for ${sq.mortgage_value}"]


def unmortgage_property(state: GameState, player: PlayerState, position: int) -> list[str]:
    sq = SQUARE_BY_POS[position]
    if position not in player.mortgaged:
        return ["Property is not mortgaged"]

    cost = int(sq.mortgage_value * UNMORTGAGE_RATE)
    if player.cash < cost:
        return [f"Insufficient cash to unmortgage (need ${cost})"]

    player.mortgaged.discard(position)
    player.cash -= cost
    return [f"{player.name} unmortgages {sq.name} for ${cost}"]


# --- Buying ---

def buy_property(state: GameState, player: PlayerState, position: int) -> list[str]:
    sq = SQUARE_BY_POS[position]
    if state.ownership.get(position) is not None:
        return ["Property already owned"]
    if player.cash < sq.price:
        return ["Insufficient cash"]

    player.cash -= sq.price
    player.properties[position] = 0
    state.ownership[position] = player.player_id
    return [f"{player.name} buys {sq.name} for ${sq.price}"]


# --- Auction ---

def run_auction(state: GameState, position: int, agents: list) -> list[str]:
    """
    Open ascending auction. Each agent is called for a bid until all pass.
    agents: list of agent objects with method bid(state, position, current_high, current_bidder) -> int
    Returns events log. Winner takes the property.
    """
    sq = SQUARE_BY_POS[position]
    events = [f"Auction started for {sq.name}"]
    active = [p for p in state.active_players()]
    if not active:
        return events

    current_high = 0
    current_bidder = None
    passes = 0

    # Cycle through players until all pass
    i = 0
    agent_map = {a.player_id: a for a in agents}

    while True:
        player = active[i % len(active)]
        agent = agent_map.get(player.player_id)
        if agent is None:
            i += 1
            passes += 1
            if passes >= len(active):
                break
            continue

        bid = agent.auction_bid(state, position, current_high)
        if bid <= current_high:
            passes += 1
            events.append(f"{player.name} passes (high bid ${current_high})")
        else:
            current_high = bid
            current_bidder = player
            passes = 0
            events.append(f"{player.name} bids ${bid}")

        i += 1
        if passes >= len(active):
            break

    if current_bidder and current_high > 0:
        current_bidder.cash -= current_high
        current_bidder.properties[position] = 0
        state.ownership[position] = current_bidder.player_id
        events.append(f"{current_bidder.name} wins auction for {sq.name} at ${current_high}")
    else:
        events.append(f"No bids — {sq.name} remains with bank")

    return events


# --- Card Effects ---

def apply_card(state: GameState, player: PlayerState, card: Card, dice_total: int = 7) -> list[str]:
    events = [f"{player.name} draws: {card.name}"]

    if card.effect == CardEffect.ADVANCE_TO:
        if card.amount == 30:  # Go To Jail card
            events += send_to_jail(player)
        else:
            events += teleport_to(state, player, card.amount, card.collect_if_pass_go)

    elif card.effect == CardEffect.ADVANCE_TO_NEAREST_RR:
        target = nearest_railroad(player.position)
        events += teleport_to(state, player, target, collect_go=True)
        owner = state.owner_of(target)
        if owner and owner.player_id != player.player_id and target not in owner.mortgaged:
            count = owner.railroad_count(RAILROAD_POSITIONS)
            rent = railroad_rent(count) * (2 if card.double_rr_rent else 1)
            events += collect_rent(state, player, owner, rent)

    elif card.effect == CardEffect.ADVANCE_TO_NEAREST_UTIL:
        target = nearest_utility(player.position)
        events += teleport_to(state, player, target, collect_go=True)
        owner = state.owner_of(target)
        if owner and owner.player_id != player.player_id and target not in owner.mortgaged:
            rent = utility_rent(2, dice_total)  # always 10× when card-directed
            events += collect_rent(state, player, owner, rent)

    elif card.effect == CardEffect.GO_BACK:
        new_pos = (player.position - card.amount) % 40
        player.position = new_pos
        events.append(f"{player.name} goes back {card.amount} to {SQUARE_BY_POS[new_pos].name}")

    elif card.effect == CardEffect.GO_TO_JAIL:
        events += send_to_jail(player)

    elif card.effect == CardEffect.COLLECT:
        player.cash += card.amount
        events.append(f"{player.name} collects ${card.amount} from bank")

    elif card.effect == CardEffect.PAY:
        player.cash -= card.amount
        events.append(f"{player.name} pays ${card.amount} to bank")

    elif card.effect == CardEffect.COLLECT_FROM_EACH:
        others = [p for p in state.active_players() if p.player_id != player.player_id]
        for other in others:
            amt = min(card.amount, other.cash)
            other.cash -= amt
            player.cash += amt
        events.append(f"{player.name} collects ${card.amount} from each player")

    elif card.effect == CardEffect.PAY_EACH:
        others = [p for p in state.active_players() if p.player_id != player.player_id]
        for other in others:
            amt = min(card.amount, player.cash)
            player.cash -= amt
            other.cash += amt
        events.append(f"{player.name} pays ${card.amount} to each player")

    elif card.effect == CardEffect.GOOJF:
        player.goojf_cards += 1
        events.append(f"{player.name} receives Get Out of Jail Free card")

    elif card.effect == CardEffect.REPAIRS:
        total = 0
        for pos, houses in player.properties.items():
            if houses == 5:
                total += card.hotel_rate
            elif houses > 0:
                total += card.house_rate * houses
        player.cash -= total
        events.append(f"{player.name} pays ${total} for repairs")

    return events


# --- Bankruptcy ---

def liquidate_player(state: GameState, player: PlayerState) -> int:
    """Sell all buildings, mortgage all properties. Return total cash raised."""
    raised = 0
    sq_map = SQUARE_BY_POS

    # Sell all buildings
    for pos in list(player.properties.keys()):
        while player.properties.get(pos, 0) > 0:
            ok, _ = can_sell_house(state, player, pos)
            if not ok:
                break
            sq = sq_map[pos]
            houses = player.properties[pos]
            if houses == 5:
                state.bank.hotels += 1
                state.bank.houses -= 4
                player.properties[pos] = 4
            else:
                state.bank.houses += 1
                player.properties[pos] -= 1
            raised += sq.house_cost // 2
            player.cash += sq.house_cost // 2

    # Mortgage all unmortgaged properties
    for pos in list(player.properties.keys()):
        if pos not in player.mortgaged:
            sq = sq_map[pos]
            player.mortgaged.add(pos)
            player.cash += sq.mortgage_value
            raised += sq.mortgage_value

    return raised


def declare_bankruptcy(state: GameState, bankrupt: PlayerState, creditor: PlayerState | None) -> list[str]:
    """
    Bankrupt player transfers all assets to creditor (or bank if creditor is None).
    """
    events = [f"{bankrupt.name} declares bankruptcy"]
    liquidate_player(state, bankrupt)

    if creditor:
        # Transfer cash and properties to creditor
        creditor.cash += bankrupt.cash
        for pos in bankrupt.properties:
            creditor.properties[pos] = 0
            state.ownership[pos] = creditor.player_id
            if pos in bankrupt.mortgaged:
                creditor.mortgaged.add(pos)
        events.append(f"All assets transferred to {creditor.name}")
    else:
        # Return to bank
        for pos in bankrupt.properties:
            del state.ownership[pos]
        events.append("All assets returned to bank")

    bankrupt.cash = 0
    bankrupt.properties = {}
    bankrupt.mortgaged = set()
    bankrupt.is_bankrupt = True
    return events


# --- Income Tax ---

def pay_income_tax(state: GameState, player: PlayerState) -> list[str]:
    from engine.board import SQUARE_BY_POS
    assets = player.net_worth(SQUARE_BY_POS)
    tax = min(200, int(assets * 0.10))
    player.cash -= tax
    return [f"{player.name} pays Income Tax of ${tax} (min $200 or 10% of ${assets})"]
