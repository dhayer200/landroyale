# Land Royale — Features & Rules

## What it is
Land Royale is a competitive online property-trading board game. Every game is rated. Players buy, trade, and develop properties on a 40-square board, collecting rent and bankrupting opponents. An AI bot (Elizabeth) is always available to fill open seats.

---

## Board

- **40 squares**: 22 color properties, 4 railroads, 2 utilities, Chance, Community Chest/City Fund, taxes, Go, Jail, Free Parking, Go to Jail
- **8 color groups**: Brown (2), Light Blue (3), Pink (3), Orange (3), Red (3), Yellow (3), Green (3), Dark Blue (2)
- **4 railroads**: North Line, East Line, South Line, West Line
- **2 utilities**: Power Grid, City Water

---

## Objective
Be the last player standing. You win when all other players are bankrupt.

---

## Turn structure
1. Roll two dice (doubles let you roll again; three consecutive doubles sends you to Jail)
2. Move your token to the new square
3. Resolve the square (buy, pay rent, draw a card, pay tax, etc.)
4. Optionally: manage properties (build/sell houses, mortgage/unmortgage), propose trades
5. End your turn

---

## Money

- **Starting cash**: $1,500
- **Pass Go**: collect $200
- **Property Tax**: $200 flat
- **Wealth Tax**: $100 flat

---

## Properties

### Buying
- When you land on an unowned property you may buy it at the listed price.
- If you decline, an **auction** starts immediately — any player can bid from $1.

### Rent
- You collect rent from any player who lands on your property.
- **No monopoly (no houses)**: base rent listed on the deed.
- **Color set (no houses)**: base rent ×2.
- **1–4 houses / hotel**: rent rises sharply at each level. Most groups peak around 3–4 houses for ROI.
- **Railroads**: $25 × number of railroads the same owner holds (1=25, 2=50, 3=100, 4=200).
- **Utilities**: 4× the dice roll (one utility owned) or 10× the dice roll (both utilities owned).
- No rent is collected on a mortgaged property.

### Building
- You must own the **entire color group** to build.
- **Even building rule**: you must keep house counts within 1 of each other across the group. You cannot put 2 houses on one property until all properties have at least 1.
- Bank has **32 houses** and **12 hotels** total. Building may be blocked if supply runs out (strategic advantage: "house lock").
- Hotels replace 4 houses (the 4 houses return to the bank).
- **House cost**: varies by color group (printed on deed).
- **Hotel cost**: same as one house (plus the 4 houses you trade in).

### Selling houses/hotels
- Sell back at **half the house cost**.
- Hotel → 4 houses (if bank supply allows); otherwise hotel → cash (half hotel price).

### Mortgaging
- Mortgage a property for **50% of its face value**.
- No rent collected while mortgaged.
- Lift a mortgage for **110% of face value** (the extra 10% is interest).
- You can trade mortgaged properties. The new owner pays 10% interest immediately, or pays 110% to fully unmortgage.

---

## Jail
- Sent to Jail by: landing on Go to Jail, drawing a "Go to Jail" card, or rolling doubles 3 times in a row.
- **Ways out**: roll doubles on your turn (no extra turn), pay $50 bail before rolling, use a Get Out of Jail Free card.
- If you haven't escaped after 3 turns, you must pay $50 and move.
- You **can still collect rent** while in Jail.

---

## Chance & Community Chest (Opportunity / City Fund)
- 16 cards each, cyclic shuffle (reshuffled only when deck is exhausted).
- Cards can: collect/pay fixed amounts, advance to a square, repair houses/hotels, get out of jail free.
- Get Out of Jail Free cards can be held and used later, or traded.

---

## Trading
- Trades can be proposed on **your turn only**, before or after rolling.
- **Tradeable**: properties (mortgaged or not), cash, Get Out of Jail Free cards.
- **Not tradeable**: houses, hotels, future promises, immunity.
- Trades are confirmed by both parties. Either side can reject.
- Keyboard shortcuts: **Enter** to send an offer, **Escape** to close the trade panel.

---

## Bankruptcy
- If you owe money you can't pay, you must liquidate: sell all houses/hotels (at half price), mortgage all properties.
- If still insolvent: assets transfer to the creditor (if a player) or return to the bank (if owed to bank/tax).
- Bankrupt players are eliminated.

---

## Auctions
- Triggered when the landing player declines to buy a property.
- Open ascending auction — any player (including the one who declined) may bid.
- Starts at $1. Minimum bid increments by $1. No upper limit.
- The highest bidder wins and pays their bid.

---

## UI Features

### Game board (center)
- Animated token movement with bounce effect.
- Owner colored dots on every owned property.
- Click any square to open the **Property Inspector** (full rent table, MSRP, mortgage values, who owns it, what they paid).
- **History scrubber**: ← → arrows to replay past game states.
- Player list shows: name, net worth, cash, property value, GOOJF cards. Click **📒** to open that player's full ledger.

### Ledger (📒 button on each player)
- Full-screen accounting view: Debit | Credit columns, one row per money-moving event.
- Shows only actual cash movements: rent, purchases, builds, mortgages, taxes, cards, bail.
- Filtered totals: total debits, total credits, net.
- Close with **Escape** or the ✕ button.

### Game log (left sidebar)
- Scrolling text log of all game events in chronological order (most recent at top).
- Color-coded: chat messages in blue, game events in white.

### Property Inspector (right panel)
- Auto-opens when you land on a square.
- Shows: color group badge, ownership status, rent table with current level highlighted, MSRP, mortgage/unmortgage values, house cost.
- **Trade for [property]** button appears when inspecting an opponent's property.

### Property management (right panel, post-roll)
- **Build/Sell**: add or remove houses. Labels show current → next house count, e.g. `[2→3]`.
- **Mortgage/Unmortgage**: shown in red. Confirmation required.
- All costly actions ask for confirmation before executing.

### Trade panel
- Select a target player, properties to offer, properties to request, optional cash amounts.
- **Enter** to send offer, **Escape** to close.

### Bot speed control (··· options menu)
- ⚡ Turbo, ⏱ Normal, 🐢 Slow, 🔬 Study — controls how fast the AI takes its turns.

### Replay
- Any game state can be revisited using the ← → arrows above the board.
- Returns to live automatically when a new event arrives.

---

## Ratings
- Every completed game updates Glicko-2 ratings for all players.
- Leaderboard available at `/leaderboard`.
- Game history available at `/history`.

---

## Modes
- **Play vs Bot**: solo game against Elizabeth (AI).
- **Private Game**: create a lobby with an invite link; up to 4 players + bots.
- **Join by Code**: enter an invite code to join a private lobby.
- **Find Game**: public matchmaking queue (1v1 or 4-player).

---

## Rules not used (explicitly excluded)
- No Free Parking jackpot
- No double salary for landing on Go (pass only = $200)
- Auctions are mandatory — cannot be skipped
- No future-payment deals or rent immunity trades
- No player loans
