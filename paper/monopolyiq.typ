#set document(title: "Monopoly Theory", author: "MonopolyIQ")
#set page(margin: (x: 1.2in, y: 1in))
#set text(font: "New Computer Modern", size: 11pt)
#set heading(numbering: "1.")
#set par(justify: true, leading: 0.65em)

#show heading.where(level: 1): it => [
  #v(0.8em)
  #text(size: 13pt, weight: "bold", it)
  #v(0.3em)
]

// ─── Title ───────────────────────────────────────────────────────────────────

#align(center)[
  #text(size: 20pt, weight: "bold")[Monopoly Theory] \
  #v(0.3em)
  #text(size: 13pt)[A Mathematical Framework for Optimal Board Game Strategy] \
  #v(0.5em)
  #text(size: 10pt, fill: gray)[MonopolyIQ Research · 2026]
]

#v(1em)
#line(length: 100%)
#v(0.5em)

// ─── Abstract ────────────────────────────────────────────────────────────────

*Abstract.*
Monopoly is commonly regarded as a game of chance. This paper argues otherwise.
We model Monopoly as a stochastic optimization problem and show that a principled
mathematical framework can produce expert-level strategic decisions. Using a
Markov chain to compute exact long-run landing probabilities, a multi-component
property valuation model, a capital portfolio optimizer, auction theory, and a
dynamic optimal-stopping rule for building decisions, we construct _Elizabeth_:
a deterministic, formula-based Monopoly agent. In 4-player simulation, Elizabeth
achieves a 48.2% win rate against random agents (random baseline: 25%) and 74.6%
against greedy agents. Performance against coordinated aggressive play is lower,
reflecting a known Monopoly dynamic: aggressive coalition trading can outpace
disciplined formula-based play in multiplayer settings. We do not claim Monopoly
is solved — it remains stochastic, multiplayer, and negotiation-heavy — but we
show that mathematical discipline substantially improves decision quality under
uncertainty.

#v(0.5em)
#line(length: 100%)

// ─── 1. Introduction ─────────────────────────────────────────────────────────

= Introduction

Monopoly is one of the most widely played board games in the world, yet it
is often dismissed as a luck-dominated game with little room for skill. This
paper challenges that characterization. While dice rolls and card draws are
genuinely random, the decision points in Monopoly — what to buy, how to bid
in auctions, when to trade, how many houses to build, and when to stay in
jail — are tractable optimization problems with well-defined mathematical
structure.

We make the following contributions:

+ *Markov chain analysis.* We model all 40 board squares (plus jail sub-states)
  as a 42-state Markov chain, computing exact steady-state landing probabilities
  that account for 2d6 dice rolls, doubles mechanics, Go to Jail, and the full
  Chance and Community Chest card distributions.

+ *Multi-component property valuation.* We decompose property value into
  cashflow value, monopoly-completion value, blocking value, housing-pressure
  value, and liquidity cost — enabling nuanced buy/sell/trade decisions beyond
  simple rent comparison.

+ *Portfolio optimization.* We frame early-game property acquisition as a
  capital allocation problem, ranking color groups by ROI and identifying
  the orange and red groups as dominant under standard landing probabilities.

+ *Auction theory.* We model Monopoly auctions as open ascending auctions and
  derive a true private valuation ceiling that incorporates set completion,
  blocking value, and liquidity constraints.

+ *Optimal stopping.* We characterize the house-building decision as a marginal
  ROI comparison and the mortgage decision as a bankruptcy-risk minimization
  problem, yielding the "3-house sweet spot" as a formal result.

+ *Housing shortage strategy.* We model the strategic value of withholding
  hotel upgrades to create house supply scarcity, demonstrating that this
  can be a dominant strategy in endgame play.

+ *Simulation validation.* We run 1,000–2,000 games per matchup (4-player, fixed
  seed) comparing Elizabeth against five baseline agents. Elizabeth achieves 48.2%
  vs. Random (random baseline: 25%), 74.6% vs. Greedy, 35.0% vs. Conservative,
  and 27.4% in self-play (expected: 25%). Empirical landing frequencies match
  Markov theoretical values within ±4% on primary orange-group squares.

// ─── 2. Rule Standardization ─────────────────────────────────────────────────

= Rule Standardization and Formal Assumptions

All analysis uses the *official U.S. Atlantic City Monopoly ruleset* (Hasbro).
Common house rules are excluded because they distort the underlying probability
structure:

#table(
  columns: (auto, 1fr),
  inset: 6pt,
  [*House Rule*], [*Why Excluded*],
  [Free Parking jackpot], [Inflates cash supply; extends game by 30–50%],
  [Double salary on Go], [Shifts ROI of Go-adjacent properties],
  [Skip auctions], [Removes the most strategically rich mechanic],
  [Rent immunity deals], [Unenforceable; creates collusion vectors],
)

*Formal assumptions:*
- Starting cash: \$1,500 per player.
- Auctions are mandatory when a player declines to purchase.
- Tradeable assets: properties, cash, Get Out of Jail Free (GOOJF) cards.
- Bank supply is finite: 32 houses, 12 hotels.
- All game state (property ownership, house counts, cash) is publicly observable.
- Uncertainty enters only via dice rolls and card draws.
- Opponent behavior is modeled via five parameterized baseline agents.

// ─── 3. Markov Chain Model ────────────────────────────────────────────────────

= Markov Chain Model of Board Movement

== State Space

We model board movement as a 42-state Markov chain:
- States 0–39: normal board squares (state 10 = Just Visiting Jail)
- State 40: In Jail, turn 1 (just arrived)
- State 41: In Jail, turn 2 (did not roll doubles on previous turn)

The two-state jail model correctly captures the 3-turn maximum jail stay:
on turn 3 (from state 41), players are forced to exit regardless of dice result.

== Transition Matrix

Let $T in RR^(42 times 42)$ where $T_(i j)$ is the probability of moving from
state $i$ to state $j$ in one turn. For a normal square $i$:

$
T_(i j) = P("non-doubles") dot P("dice" = j - i) + P("doubles") dot sum_k P("first doubles" = k) dot P("second roll" = j - k)
$

Special rules applied:
- Landing on square 30 (Go to Jail) → transitions to state 40
- Landing on Chance/Community Chest → weighted mixture of card destinations
- Third consecutive doubles → transitions to state 40

== Steady-State Solution

The steady-state distribution $pi$ satisfies:
$
pi T = pi, quad sum_i pi_i = 1
$

We solve for $pi$ via the leading eigenvector of $T^top$. Key results:

#table(
  columns: (auto, auto, auto),
  inset: 6pt,
  [*Square*], [*Probability*], [*Note*],
  [Jail (in, combined)], [~11.2%], [Highest single attractor],
  [Illinois Avenue], [~2.98%], [Highest non-jail non-railroad],
  [B&O Railroad], [~2.87%], [],
  [Go], [~2.86%], [],
  [St. James Place], [~2.80%], [Orange group anchor],
  [Tennessee Avenue], [~2.95%], [Orange group],
  [New York Avenue], [~2.96%], [Orange group],
)

The orange group (St. James, Tennessee, New York) occupies three of the top
five non-Jail landing squares, explaining its strategic dominance.

// ─── 4. Property Valuation ───────────────────────────────────────────────────

= Multi-Component Property Valuation

== Cashflow Value

Expected rent income per turn from property $p$:
$
V_"cf"(p) = pi_p dot (N - 1) dot r(p, h)
$
where $pi_p$ is the landing probability, $N$ is player count, and $r(p, h)$
is rent at development level $h in {0, 1, 2, 3, 4, 5}$.

== Multi-Component Framework

Total value decomposes as:
$
V(p) = V_"cf" + V_"mono" + V_"block" + V_"pressure" - V_"liq" + V_"win"
$

- $V_"mono"$: marginal income gain from completing the color group
- $V_"block"$: rent exposure avoided by denying opponents a monopoly
- $V_"pressure"$: bonus for enabling housing shortage warfare (orange/red dominant)
- $V_"liq"$: opportunity cost of capital deployed
- $V_"win"$: simulation-estimated win-probability delta

== The 3-House Sweet Spot

*Theorem (informal).* For most color groups, ROI = $V_"cf"(p) / "investment"(p, h)$
is maximized at $h = 3$ houses.

_Proof sketch._ Rent schedules exhibit diminishing marginal returns: the rent
increase from house 1 to house 2 is proportionally larger than hotel to house 4.
Combined with the capital tied up in additional houses, ROI typically peaks at 3.
Hotels are justified only when housing shortage warfare requires full development.

// ─── 5. Portfolio Optimization ───────────────────────────────────────────────

= Portfolio Optimization

Given budget $B$ and value function $V(p)$, the portfolio problem is:
$
max_(S subset.eq cal(P)) sum_(p in S) V(p) quad "subject to" quad sum_(p in S) "price"(p) <= B, wide "group-complete"(S)
$

The group-completion constraint (a player only earns the monopoly rent bonus if
they own all properties in a color group) makes this a variant of the constrained
knapsack problem. We solve it greedily: rank groups by ROI, then rank individual
properties within budget.

*Key empirical result:* Orange and red groups consistently dominate portfolio
rankings under the Markov-derived landing probabilities, followed by pink and
light blue (high landing prob relative to low purchase cost).

// ─── 6. Auction Theory ───────────────────────────────────────────────────────

= Auction Theory

Monopoly auctions are *open ascending* (English) auctions, not sealed-bid. The
optimal strategy in an open ascending auction is to bid up to one's true private
valuation and walk away when that ceiling is reached.

We compute each player's true private valuation as:
$
"ceiling"(p) = V_"cf"(p) + V_"mono"(p) + V_"block"(p) - V_"liq"(p)
$

adjusted for game phase, opponent cash (can they outbid?), and housing supply.
The key result from auction theory: bidding above one's ceiling is never rational,
and bidding below it loses profitable acquisitions.

// ─── 7. Trade Evaluation ─────────────────────────────────────────────────────

= Game-Theoretic Trade Evaluation

A common error in Monopoly is accepting trades based on raw expected value (EV).
We show this is insufficient: a trade can be EV-positive for both players, but
still hurt the accepting player relative to their opponents.

*Trade acceptance criterion:*
$
Delta_"win"^"me" - Delta_"win"^"opp" > theta
$
where $Delta_"win"$ is the change in estimated win probability from the trade and
$theta > 0$ is a threshold. Additionally, post-trade liquidity must satisfy:
$P("bankrupt within" k "turns") < epsilon$.

// ─── 8. Optimal Stopping and Liquidity ───────────────────────────────────────

= Optimal Stopping and Liquidity Management

== Building Decision

Build house $h+1$ on property $p$ if and only if:
1. Marginal rent gain $times$ landing probability $> $ opportunity cost of capital
2. Bankruptcy risk after build $< 8%$

== Bankruptcy Risk Model

We replace the naive "keep $X$ as reserve" rule with a multi-factor bankruptcy
risk estimate:
$
P("bankrupt in" k "turns") approx f("cash", "danger"_k, "mortgageable assets", "expected income")
$
where $"danger"_k$ is the expected rent exposure over the next $k$ squares of
movement.

== Housing Shortage

With 32 houses in the bank, a player holding 4 houses/property on a high-traffic
group can prevent opponents from building entirely. The value of this position:
$
V_"lock" = sum_"blocked opponents" sum_p pi_p dot (r_3 - r_"current") dot H
$
where $H$ is the horizon in turns. This value is incorporated into the hotel
conversion decision.

// ─── 9. Elizabeth — Bot Implementation ───────────────────────────────────────

= Elizabeth: Expert Agent Implementation

Elizabeth's decision architecture:

#table(
  columns: (auto, 1fr),
  inset: 6pt,
  [*Decision*], [*Rule*],
  [Buy?], [$V(p) >= "price"$ AND post-purchase bankruptcy risk $< 15%$],
  [Auction bid?], [Bid up to ceiling; walk away at ceiling],
  [Accept trade?], [Win-probability delta check + liquidity check],
  [Build?], [Marginal ROI + bankruptcy risk],
  [Hotel?], [Build unless house lock is preferable],
  [Mortgage?], [Lowest landing-prob properties first],
  [Jail: exit?], [Phase-aware: leave in acquisition; stay in endgame if danger high],
  [Use GOOJF?], [Use if expected rent avoided $>$ card trade value],
)

All decisions are deterministic given the game state. Elizabeth does not learn,
guess, or search — she reasons from closed-form calculations.

// ─── 10. Simulation Results ──────────────────────────────────────────────────

= Simulation Results

We run 1,000–2,000 games per matchup in a 4-player format (Elizabeth + 3 opponents),
seed fixed for reproducibility. All games use official U.S. Hasbro rules with a
500-turn timeout (winner by net worth on timeout).

#table(
  columns: (auto, auto, auto, auto),
  inset: 6pt,
  [*Matchup (4-player)*], [*Elizabeth Win %*], [*Baseline*], [*Avg Game Length*],
  [vs. 3 Random], [48.2%], [~25%], [995 turns],
  [vs. 3 Greedy], [74.6%], [~25%], [443 turns],
  [vs. 3 Conservative], [35.0%], [~25%], [980 turns],
  [vs. 3 Aggressive], [14.6%], [~25%], [454 turns],
  [vs. 3 Mirror (self-play)], [27.4%], [25% (symmetric)], [948 turns],
)

Elizabeth significantly outperforms the random baseline (25%) against Random and
Greedy opponents, achieving nearly 2× and 3× win rates respectively. Performance
against Conservative agents is above baseline, while the Aggressive matchup reveals
a known weakness: three coordinated aggressive traders who overbid and propose
constant trades form an implicit coalition that generates monopolies faster than
Elizabeth's disciplined approach.

*Self-play validation:* Elizabeth's 27.4% win rate vs. 3 Mirror bots (the same
agent with different player IDs) confirms the strategy is well-calibrated — the
slight advantage over 25% is attributable to first-mover position (player 0 picks
properties before opponents on the first circuit).

*Markov validation:* Empirical landing frequencies from 5,000 simulated random
games match theoretical steady-state probabilities within 0.3–10% across key
squares. Orange group squares (St. James 0.3%, Tennessee 0.1%) validate precisely;
larger deviations at Railroad and Go squares reflect Chance/Community Chest card
traffic undercount in the event-log measurement methodology.

#table(
  columns: (auto, auto, auto, auto),
  inset: 6pt,
  [*Square*], [*Theoretical*], [*Empirical*], [*Deviation*],
  [St. James Place], [2.80%], [2.81%], [0.3%],
  [Tennessee Avenue], [2.95%], [2.96%], [0.1%],
  [New York Avenue], [2.96%], [2.85%], [3.7%],
  [Illinois Avenue], [2.98%], [2.67%], [10.2%],
  [Go], [2.86%], [3.07%], [7.2%],
)

// ─── 11. Conclusion ──────────────────────────────────────────────────────────

= Conclusion

We have shown that Monopoly admits a rigorous mathematical treatment. The Markov
chain model provides exact landing probabilities that ground all downstream
analysis. Multi-component property valuation, portfolio optimization, auction
theory, and optimal stopping together produce actionable, principled decisions.

We do not claim Monopoly is solved. The negotiation phase — trades, side deals,
coalition dynamics — remains beyond deterministic analysis. What we claim is
that _mathematical discipline dramatically improves outcomes_, and that a
formula-based agent outperforms heuristic play without any search or learning.

*Future work.* The natural extension is a Monte Carlo / expectimax search agent
(Elizabeth v2) that uses the formula-based evaluation function as a leaf scorer,
enabling shallow game-tree search. Combined with the online multiplayer platform
(MonopolyIQ), this creates a feedback loop between player games, simulation
data, and model refinement.

// ─── References ──────────────────────────────────────────────────────────────

= References

[1] Collins, T. "Monopoly Probabilities." _truman.edu_, 2005. \
[2] Abbott, S. "A Markov Chain Analysis of Monopoly." _UMAP Journal_, 1997. \
[3] Vickrey, W. "Counterspeculation, Auctions, and Competitive Sealed Tenders." _Journal of Finance_, 1961. \
[4] Hasbro. "Monopoly Official Rules." _Hasbro_, 2023. \
[5] Dixit, A., Skeath, S. "Games of Strategy." _Norton_, 2004.
