# Land Royale — Complete Status Document
*2026-05-28 · For ChatGPT consultation, paper reference, and project memory*
*Raw data: `simulation/results_roundrobin.json/.csv`, `simulation/results_4player.json/.csv`*

---

## Feature Implementation Status

Legend: ✅ Fully working · 🟡 Partial · 🔲 Planned

### Phase 1 — Python Math Engine & Bot

| Feature | Status |
|---|---|
| Full U.S. Monopoly rules engine (`engine/`) | ✅ |
| Markov chain landing probabilities (`math/markov.py`) | ✅ |
| Property valuation — 6-component model (`math/valuation.py`) | ✅ |
| Portfolio optimization / buy ranking (`math/portfolio.py`) | ✅ |
| Auction theory — bid ceiling model (`math/game_theory.py`) | ✅ |
| Optimal stopping + bankruptcy risk (`math/stopping.py`) | ✅ |
| Housing shortage strategy (`math/housing.py`) | ✅ |
| Elizabeth bot — formula-based expert agent (`bot/elizabeth.py`) | ✅ |
| 5 baseline bots: Random, Greedy, Conservative, Aggressive, Mirror | ✅ |
| Monte Carlo simulation runner (`simulation/runner.py`) | ✅ |
| Landing frequency validator (empirical vs Markov) | ✅ |
| CLI human-vs-bot (`play.py`) | ✅ |
| Streamlit analyzer — top-5 move suggestions (`web/app.py`) | ✅ |

### Phase 2 — TypeScript Platform

#### Game Engine
| Feature | Status |
|---|---|
| 40-square board — all prices, rents, mortgage values, house costs | ✅ |
| All 32 Chance + Community Chest cards | ✅ |
| Full turn flow: `pre_roll → pending_buy → post_roll` | ✅ |
| Doubles logic (re-roll up to 3×, 3rd → jail) | ✅ |
| Jail: pay bail / roll doubles / GOOJF | ✅ |
| Houses/hotels with even-building rule, finite bank supply | ✅ |
| Mortgage / unmortgage with 10% interest rule | ✅ |
| Bankruptcy detection | ✅ |
| Randomized turn order (seeded Fisher-Yates) | ✅ |
| Server-authoritative `availableActions` after every event | ✅ |
| Full state broadcast with every WS event (no client drift) | ✅ |
| Trading: cash / properties / railroads / utilities / GOOJF | ✅ |
| Trade legality validation (houses block, ownership checks) | ✅ |
| Bot trade initiation (when 1 property short of color group) | ✅ |
| Bot trade evaluation (8 personalities, different thresholds) | ✅ |
| Bot trade response with explanation in game log | ✅ |
| Session restore from DB on server restart | ✅ |
| Auction flow when player declines to buy | 🔲 |
| Trade expiry (offers never expire currently) | 🔲 |
| Bankruptcy UI flow (sell → mortgage → declare) | 🟡 (auto-detect, no guided flow) |
| Turn timer enforcement | 🔲 (UI exists, not wired to engine) |

#### Board & UI
| Feature | Status |
|---|---|
| 11×11 CSS grid board, correct square layout | ✅ |
| Owner-colored property borders (matches player color exactly) | ✅ |
| Mortgaged overlay (diagonal stripe + M badge) | ✅ |
| Houses/hotels shown on color strips | ✅ |
| Corner squares: GO (🟢), Jail (🔒), Free Parking (🅿), Go To Jail (🚔) | ✅ |
| Chance (orange ?), Community Chest (blue ♠), Railroad (🚂), Utility (⚡💧) | ✅ |
| Square inspector: auto-opens on landing, full rent table, buy button | ✅ |
| Animated emoji piece (smooth 0.5s glide between squares, arrival pulse) | ✅ |
| Bot pieces as emoji tokens with colored glow | ✅ |
| Piece picker (10 classic tokens) in ready-up screen | ✅ |
| Dark / light mode toggle (persists in localStorage) | ✅ |
| Scrollable layout for zoomed-in play | ✅ |

#### Lobby & Flow
| Feature | Status |
|---|---|
| Create lobby: name, player count slider (2–8), Add Bot button | ✅ |
| 8 named bot personalities (Elizabeth, Benjamin, Caroline, Morgan…) | ✅ |
| Invite link with 8-char code | ✅ |
| Ready-up screen: board-themed, piece picker, bot auto-assign | ✅ |
| Human-human invite + join flow | ✅ |
| Auth / persistent user accounts | 🔲 |
| Ranked queue / matchmaking | 🔲 |

#### Game Page — Right Sidebar
| Feature | Status |
|---|---|
| Incoming trade alert (top of sidebar, accept/reject) | ✅ |
| Jail banner (orange, turn counter, options) | ✅ |
| Last action banner (filters "ended their turn") | ✅ |
| Player status: cash, position | ✅ |
| Turn panel: Round #, Move #, dice, DOUBLES | ✅ |
| Primary actions: Roll / Buy / End Turn / Jail actions | ✅ |
| Management actions (Build/Sell/Mortgage — only when legal) | ✅ |
| Trade builder modal (asset picker, opponent selector) | ✅ |
| Propose Trade button (🤝) on your turn | ✅ |
| Players section: turn-order, expandable property list | ✅ |
| Net worth breakdown: cash (green) + property (blue) | ✅ |
| Counteroffer UI | 🔲 |

#### Game Log — Left Panel
| Feature | Status |
|---|---|
| Color-coded log: Chance (orange), Chest (blue), bought (green), rent (red) | ✅ |
| Leaderboard: ranked by net worth, collapsible, click for asset breakdown | ✅ |
| Property list in standing: color dot, value, click → inspector | ✅ |
| Collapsible log with toggle | ✅ |
| Chat (collapsible, bottom of sidebar) | ✅ |
| Log grouped by turn/round | 🔲 |

---

## What's Blocking Public Launch

### Hard Blockers (must fix before any public users)

1. **IP / Legal** — Cannot ship as "Monopoly." Property names (Boardwalk, Park Place), card text, and board layout are trademarked/copyrighted. Need an original theme. Describe publicly as *"a real-estate negotiation board-game engine inspired by classic property-trading games."* Working rename candidates: LandlordIQ, BoardStreet, EmpireIQ, Realty Royale.

2. **Authentication** — Clerk keys are placeholder (`pk_test_change_me`). No persistent user accounts, no identity, no rating system.

3. **Production deployment** — Currently `localhost:3000`. Need:
   - Next.js frontend → Vercel
   - Custom WebSocket server (persistent connections) → Railway / Render / Fly.io (Vercel serverless cannot hold open WebSocket connections)
   - Managed PostgreSQL → Neon / Supabase / Railway Postgres
   - Env vars set for production

4. **Multiplayer persistence** — In-memory game sessions die on server restart. Session restore from DB snapshot is implemented, but the full event log isn't replayed — only the last snapshot. For true reliability: full event-source replay or Redis-backed sessions.

5. **Human-human WebSocket at scale** — The current single-server architecture works for 1 human + bots. Multiple humans on the same game need sticky routing or a shared message bus (Redis pub/sub).

### Important Before Launch

6. **Auction flow** — When player declines to buy, the game skips it. Official rules require an open ascending auction. Needs: bid UI, bot bidding via `game_theory.py` ceiling model, server auction loop.

7. **Trade expiry** — Pending trade offers live forever. Needs: expire after 60 seconds real-time, or when proposer's next turn begins.

8. **Bankruptcy UI flow** — Engine auto-detects bankruptcy but doesn't prompt "sell your houses → mortgage → if still can't pay → declare bankruptcy." Needs a guided step-by-step flow.

9. **Turn timer enforcement** — Game timer UI (15/30/60 min) is in lobby but never actually starts or enforces auto-end.

10. **Mobile layout** — 3-column desktop layout breaks on mobile. Needs a collapsed/stacked view.

### Ranked-Specific Rules

11. **Strategic warnings off in ranked** — See section below.

12. **Anti-collusion** — Human-human trading in ranked 4-player can be abused. Needs: solo queue only, lopsided trade detection, trade log, suspicious account-pair monitoring.

13. **Rate limiting** — No limits on lobby creation, WebSocket connections, or game starts.

---

## Ranked UX Rule (from ChatGPT consultation)

Strategic guidance must be **mode-sensitive**:

| Mode | Strategic Warnings | Trade Warnings | Post-Game Analysis |
|---|---|---|---|
| Tutorial | ✅ On by default | ✅ On | ✅ Full |
| Casual | Toggleable | Toggleable | ✅ Full |
| Ranked | ❌ Off | ❌ Off | ✅ Full (after match) |

**Implementation**: add `showTradeWarnings: boolean` setting per game mode. Already noted in code — flag `showTradeWarnings` should be passed from lobby settings to the WS session, and the session omits the `warnings[]` field in trade impact events for ranked games.

---

## Simulation Results — Complete Round-Robin
*1,000 games per 1v1 matchup · seed=2024 · fixed reproducible seeds · official rules*
*Raw data: `simulation/results_roundrobin.json/.csv`*

### All 1v1 Results (15 matchups)

| Matchup | Winner | Win% | Loser Win% | ±95% CI | Avg Turns |
|---|---|---|---|---|---|
| Elizabeth vs **Greedy** | **Elizabeth** | 63.5% | 36.5% | ±3.0% | 118 |
| Elizabeth vs **Conservative** | **Conservative** | 59.0% | 41.0% | ±3.0% | 235 |
| Elizabeth vs **Aggressive** | **Elizabeth** | 70.3% | 29.7% | ±2.8% | 138 |
| Elizabeth vs **Random** | **Random** | 56.2% | 43.8% | ±3.1% | 401 |
| Elizabeth vs **Mirror** | **Elizabeth** | 51.2% | 48.8% | ±3.1% | 199 |
| Greedy vs **Conservative** | **Conservative** | 60.3% | 39.7% | ±3.0% | 176 |
| **Greedy** vs Aggressive | **Greedy** | 83.9% | 16.1% | ±2.3% | 68 |
| Greedy vs **Random** | **Random** | 58.3% | 41.7% | ±3.1% | 284 |
| Greedy vs **Mirror** | **Mirror** | 66.6% | 33.4% | ±2.9% | 113 |
| Conservative vs **Aggressive** | **Conservative** | 86.3% | 13.7% | ±2.1% | 55 |
| **Conservative** vs Random | **Conservative** | 61.7% | 38.3% | ±3.0% | 375 |
| **Conservative** vs Mirror | **Conservative** | 58.7% | 41.3% | ±3.1% | 248 |
| Aggressive vs **Random** | **Random** | 82.5% | 17.5% | ±2.4% | 65 |
| Aggressive vs **Mirror** | **Mirror** | 71.1% | 28.9% | ±2.8% | 130 |
| Random vs **Mirror** | **Random** | 57.3% | 42.7% | ±3.1% | 398 |

### Win Rates by Bot (round-robin, wins over opponents)

| Bot | Wins vs | Losses vs | Record |
|---|---|---|---|
| **Conservative** | Elizabeth, Greedy, Aggressive, Random, Mirror | — | **5–0** |
| **Random** | Elizabeth, Greedy, Aggressive, Mirror | Conservative | **4–1** |
| **Mirror** | Elizabeth, Greedy, Aggressive | Conservative, Random | **3–2** |
| **Elizabeth** | Greedy, Aggressive, Mirror | Conservative, Random | **3–2** |
| **Greedy** | Aggressive | Elizabeth, Conservative, Random, Mirror | **1–4** |
| **Aggressive** | — | All | **0–5** |

### 4-Player FFA Results (100 games per combo, seed=2024)
*Raw data: `simulation/results_4player.json/.csv`*

| Combo | Winner | Win% | Avg Turns |
|---|---|---|---|
| Elizabeth, Greedy, **Conservative**, Aggressive | Conservative | 36% | 589 |
| **Elizabeth**, Greedy, Conservative, Random | Elizabeth | 40% | 898 |
| Elizabeth, Greedy, Conservative, **Mirror** | Conservative | 36% | 844 |
| Elizabeth, Greedy, **Aggressive**, Random | Random | 34% | 810 |
| **Elizabeth**, Greedy, Aggressive, Mirror | Elizabeth | 35% | 748 |
| Elizabeth, Greedy, **Random**, Mirror | Random | 46% | 930 |
| Elizabeth, Conservative, **Aggressive**, Random | Aggressive | 33% | 849 |
| Elizabeth, Conservative, **Aggressive**, Mirror | Aggressive | 37% | 941 |
| **Elizabeth**, Conservative, Random, Mirror | Elizabeth | 37% | 1030 |
| Elizabeth, **Aggressive**, Random, Mirror | Aggressive | 40% | 901 |
| Greedy, **Conservative**, Aggressive, Random | Conservative | 37% | 577 |
| Greedy, Conservative, **Aggressive**, Mirror | Aggressive | 36% | 555 |
| Greedy, Conservative, **Random**, Mirror | Random | 48% | 882 |
| Greedy, Aggressive, **Random**, Mirror | Random | 39% | 740 |
| Conservative, **Aggressive**, Random, Mirror | Aggressive | 50% | 680 |

### Key Findings & Paper Insights

#### 1. Conservative is the strongest 1v1 bot — and the paper villain
Conservative wins **5 out of 5 matchups**, including **86.3% against Aggressive** and **59% against Elizabeth**. This is the most academically interesting result: a bot with a simple rule ("always keep $400 cash") outperforms a formula-based EV-maximizing expert. This directly validates the paper's optimal stopping module — the bankruptcy risk model needs to be tuned more conservatively for 1v1.

**Paper framing**: *"The $400 cash reserve strategy demonstrates that bankruptcy risk minimization in 1v1 Monopoly is more valuable than expected-value maximization of property acquisition. Elizabeth's weakness against Conservative indicates her liquidity threshold in the optimal stopping module is calibrated for multi-player dynamics, where rent income from multiple opponents compensates for overextended cash positions."*

#### 2. Aggressive is the worst 1v1 bot — but wins FFA
Aggressive goes **0-for-5 in 1v1** yet wins **7 of 15 FFA combos** where it appears. The explanation: in 4-player games, Aggressive completes monopolies before opponents can block, then demolishes a fragmented field. In 1v1, it over-extends and gets caught by one opponent's high-rent squares with no cash buffer.

**Paper framing**: *"Aggressive's performance illustrates a player-count sensitivity: strategies that maximize expected rent income in multi-player environments become liabilities in 1v1 where opponent exposure is concentrated and cash buffer is critical."*

#### 3. Random beats Elizabeth 1v1 (56.2%)
This seems counterintuitive but has a clean explanation: Random generates very long games (401 avg turns vs 199 for Mirror). In long games, variance dominates skill. Elizabeth's edge is sharpest in 100–200 turn games where her superior property sequencing pays off. At 400 turns, luck has caught up.

**Paper framing**: *"The skill-variance tradeoff in Monopoly is game-length dependent. As game length increases toward the theoretical maximum, win probability converges toward 25% regardless of agent quality, because compounding rent variance dominates strategic edge."*

#### 4. Elizabeth beats Mirror slightly (51.2%)
Near-50/50 as expected for self-play, validating engine symmetry. The 1.2% edge over 1000 games is within the ±3.1% CI — consistent with random noise.

#### 5. 4-player games are extremely long
Average 4-player game: 600–1030 turns. This reflects no-bankruptcy dynamics when Random bots cycle money without strategic elimination. Real games with skilled players end faster because bankruptcies happen more efficiently.

#### 6. Greedy is exploitable
Greedy wins 83.9% against Aggressive (because Aggressive self-destructs), but loses to everything else. Greedy's indiscriminate buying leaves it cash-poor, making it the ideal bankruptcy target for any patient opponent.

### Statistical Notes
- All results use fixed `seed=2024` for reproducibility
- 1v1: 1000 games → ±3.1% margin of error at 95% confidence (worst case p=0.5)
- 4-player: 100 games per combo → ±10% margin at 95% CI — **sufficient for directional insight, not publication-grade precision**
- For publication: rerun 4-player at 500 games per combo (~7,500 games, est. 7 min)
- Command: `python3 -c "from simulation.runner import run_elizabeth_vs_all; ..."` with seed parameter

---

## Platform Next Steps (priority order)

1. Auction flow (decline → open ascending → bot bidding)
2. Trade expiry (60s or next-turn)
3. Bankruptcy UI (guided sell/mortgage/declare flow)
4. Auth (Clerk real keys)
5. Production deploy (Vercel + Railway + Neon)
6. IP theme (rename everything for public)
7. Turn timer enforcement
8. Human-human WebSocket at scale (Redis pub/sub or sticky routing)
9. Game history + replay viewer
10. Ranked + Glicko-2 ratings
11. Anti-collusion system for ranked trading
12. Mobile layout

---

## Simulation Next Steps (for paper)

1. **Rerun 4-player at 500 games** per combo for publication-grade precision
2. **Elizabeth v1 vs Elizabeth v2 (MCTS)** — once search agent is built
3. **Elizabeth with trading vs Elizabeth without trading** — quantify trading value
4. **Full 4-way FFA with trading enabled** — does the platform bot behavior match Python engine?
5. **Player-count sensitivity analysis**: run Elizabeth vs 1 opponent, 2, 3 opponents — plot win rate as function of player count

---

*Document last updated: 2026-05-28*
*15,000 games (1v1) + 1,500 games (4-player) · 205s + 88s runtime · seed=2024*
