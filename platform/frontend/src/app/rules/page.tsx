"use client";

import Link from "next/link";
import { useState } from "react";
import ThemeToggle from "@/components/ThemeToggle";

const SECTIONS = [
  "Overview",
  "Starting the Game",
  "Taking a Turn",
  "Properties",
  "Railroads & Utilities",
  "Building",
  "Mortgaging",
  "Trading",
  "Jail",
  "Cards",
  "Taxes & Spaces",
  "Bankruptcy",
  "Winning",
  "Auctions",
  "House Rules",
] as const;

type Section = typeof SECTIONS[number];

const COLOR_GROUPS = [
  { name: "Brown",      hex: "#92400e", props: ["Maple Lane", "Oak Street"],                          price: "$60",   house: "$50",   rents: ["$2","$10","$30","$90","$160","$250"] },
  { name: "Light Blue", hex: "#38bdf8", props: ["Pine Avenue", "Cedar Drive", "Birch Boulevard"],     price: "$100–120", house: "$50", rents: ["$6","$30","$90","$270","$400","$550"] },
  { name: "Pink",       hex: "#db2777", props: ["Harbor View", "Bay Street", "Marina Drive"],         price: "$140–160", house: "$100", rents: ["$10","$50","$150","$450","$625","$750"] },
  { name: "Orange",     hex: "#f97316", props: ["Riverside Road", "Valley Way", "Summit Street"],     price: "$180–200", house: "$100", rents: ["$14","$70","$200","$550","$750","$950"] },
  { name: "Red",        hex: "#dc2626", props: ["Northgate Road", "Eastside Avenue", "Midtown Blvd"],price: "$220–240", house: "$150", rents: ["$18","$90","$250","$700","$875","$1050"] },
  { name: "Yellow",     hex: "#ca8a04", props: ["Lakefront Drive", "Parkside Avenue", "Hilltop Gardens"], price: "$260–280", house: "$150", rents: ["$22","$110","$330","$800","$975","$1150"] },
  { name: "Green",      hex: "#16a34a", props: ["Westport Way", "Clearwater Court", "Capital Square"], price: "$300–320", house: "$200", rents: ["$26","$130","$390","$900","$1100","$1275"] },
  { name: "Dark Blue",  hex: "#1d4ed8", props: ["Skyline Tower", "The Grand Plaza"],                  price: "$350–400", house: "$200", rents: ["$35","$175","$500","$1100","$1300","$1500"] },
];

export default function RulesPage() {
  const [active, setActive] = useState<Section>("Overview");

  return (
    <main style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--text)" }}>
      {/* Nav */}
      <nav style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 24px", borderBottom: "1px solid var(--border)" }}>
        <Link href="/" style={{ fontSize: 17, fontWeight: 700, letterSpacing: -0.3, fontFamily: "var(--font-sans)", color: "var(--text)", textDecoration: "none" }}>Land Royale</Link>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <Link href="/leaderboard" style={{ fontSize: 13, color: "var(--text-muted)", textDecoration: "none" }}>Leaderboard</Link>
          <Link href="/history"     style={{ fontSize: 13, color: "var(--text-muted)", textDecoration: "none" }}>History</Link>
          <Link href="/queue"       style={{ fontSize: 13, color: "var(--text-muted)", textDecoration: "none" }}>Find Game</Link>
          <ThemeToggle inline />
        </div>
      </nav>

      <div style={{ maxWidth: 960, margin: "0 auto", padding: "32px 24px", display: "flex", gap: 32, alignItems: "flex-start" }}>

        {/* Sidebar nav */}
        <aside style={{ width: 160, flexShrink: 0, position: "sticky", top: 24 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-faint)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 }}>Rules</div>
          {SECTIONS.map(s => (
            <button key={s} onClick={() => setActive(s)} style={{
              display: "block", width: "100%", textAlign: "left", padding: "5px 10px", borderRadius: 0, marginBottom: 2,
              background: active === s ? "var(--accent-soft)" : "transparent",
              border: active === s ? "1px solid var(--accent)" : "1px solid transparent",
              color: active === s ? "var(--accent)" : "var(--text-muted)",
              fontSize: 12, cursor: "pointer",
            }}>{s}</button>
          ))}
        </aside>

        {/* Content */}
        <article style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ fontFamily: "var(--font-sans)", fontSize: 28, fontWeight: 700, marginBottom: 4, color: "var(--text)" }}>
            {active}
          </h1>
          <div style={{ height: 2, width: 40, background: "var(--accent)", borderRadius: 0, marginBottom: 24 }} />

          {active === "Overview" && (
            <div>
              <P>Land Royale is a competitive property trading game for 2–4 players. Players take turns rolling dice, moving around a 40-square board, buying properties, collecting rent, and developing their holdings. The last player standing wins.</P>
              <P>Every game is rated using the Glicko-2 system. All games — public, private, and bot games — count toward your rating.</P>
              <Rule title="Starting cash">Each player begins with <B>$1,500</B>.</Rule>
              <Rule title="Board">40 squares arranged in a loop: 22 color properties, 4 railroads, 2 utilities, 3 Opportunity (Chance) spaces, 3 City Fund (Community Chest) spaces, Start, Jail, Central Park (Free Parking), Go To Jail, Property Tax, and Wealth Tax.</Rule>
              <Rule title="Goal">Bankrupt every other player. The final solvent player wins. If time runs out, the player with the highest net worth wins.</Rule>
            </div>
          )}

          {active === "Starting the Game" && (
            <div>
              <Rule title="Turn order">Determined randomly at game start. Displayed in the board center and standings panel.</Rule>
              <Rule title="Starting cash">$1,500 per player.</Rule>
              <Rule title="Banker">The game acts as banker — it holds all unowned properties, houses, hotels, and the bank supply (32 houses, 12 hotels).</Rule>
              <Rule title="Pieces">Each player selects a token piece before the game begins.</Rule>
            </div>
          )}

          {active === "Taking a Turn" && (
            <div>
              <P>On your turn, you must roll the dice and move your piece. After moving, you handle what you land on. You may manage properties (build, sell, mortgage, trade) before rolling and after landing.</P>
              <Rule title="Roll">Click Roll Dice. You move the sum of both dice.</Rule>
              <Rule title="Doubles">Rolling doubles lets you take another turn immediately. Roll doubles three times in a row and you go directly to Jail — no passing Start.</Rule>
              <Rule title="Passing Start">Collect <B>$200</B> every time you pass or land on Start.</Rule>
              <Rule title="Landing on Start">Landing exactly on Start also pays $200 (same as passing).</Rule>
              <Rule title="End turn">After handling your landing square, click End Turn. You can build, sell houses, mortgage, or propose trades before ending.</Rule>
              <Rule title="Central Park (Free Parking)">Nothing happens. No jackpot — this is a house rule we do not use.</Rule>
            </div>
          )}

          {active === "Properties" && (
            <div>
              <P>Properties are the core asset. There are 22 color properties split into 8 groups of 2 or 3.</P>
              <Rule title="Buying">When you land on an unowned property, you may buy it at the listed price. If you decline, an auction starts immediately.</Rule>
              <Rule title="Rent">When another player lands on your property, they owe rent. If the property is mortgaged, no rent is owed.</Rule>
              <Rule title="Color group bonus">If you own all properties in a color group (a monopoly) and none are mortgaged, rent on bare properties doubles.</Rule>
              <Rule title="Paying rent">Rent is due immediately. If you cannot pay, you must raise cash by selling houses or mortgaging before declaring bankruptcy.</Rule>

              <div style={{ marginTop: 24 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-faint)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 }}>Rent Tables</div>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--border)" }}>
                        {["Group","Properties","Price","House","0","Set","1","2","3","4","Hotel"].map(h => (
                          <th key={h} style={{ padding: "4px 8px", textAlign: h === "Group" || h === "Properties" ? "left" : "right", color: "var(--text-faint)", fontWeight: 600, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.5 }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {COLOR_GROUPS.map(g => (
                        <tr key={g.name} style={{ borderBottom: "1px solid var(--border-soft)" }}>
                          <td style={{ padding: "6px 8px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <div style={{ width: 10, height: 10, borderRadius: "50%", background: g.hex, flexShrink: 0 }} />
                              <span style={{ color: "var(--text)", fontWeight: 600 }}>{g.name}</span>
                            </div>
                          </td>
                          <td style={{ padding: "6px 8px", color: "var(--text-muted)", fontSize: 11 }}>{g.props.join(", ")}</td>
                          <td style={{ padding: "6px 8px", textAlign: "right", color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{g.price}</td>
                          <td style={{ padding: "6px 8px", textAlign: "right", color: "var(--text-muted)", fontVariantNumeric: "tabular-nums" }}>{g.house}</td>
                          {g.rents.map((r, i) => (
                            <td key={i} style={{ padding: "6px 8px", textAlign: "right", color: i === 5 ? "var(--accent)" : "var(--text)", fontVariantNumeric: "tabular-nums", fontWeight: i === 5 ? 700 : 400 }}>{r}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 8 }}>Rent columns: bare · color set (no houses) · 1 house · 2 · 3 · 4 · hotel. Hotel column shown in amber.</div>
              </div>
            </div>
          )}

          {active === "Railroads & Utilities" && (
            <div>
              <Rule title="Railroads">There are 4 railroads (North, East, South, West Line), each priced at $200 (mortgage value $100). Rent scales with how many railroads the owner holds — not houses.</Rule>
              <div style={{ margin: "12px 0 20px 0", display: "flex", flexDirection: "column", gap: 4 }}>
                {[["1 railroad","$25"],["2 railroads","$50"],["3 railroads","$100"],["4 railroads","$200"]].map(([label, rent]) => (
                  <div key={label} style={{ display: "flex", justifyContent: "space-between", padding: "5px 12px", background: "var(--surface)", borderRadius: 0, fontSize: 12 }}>
                    <span style={{ color: "var(--text-muted)" }}>{label}</span>
                    <span style={{ color: "var(--text)", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{rent}</span>
                  </div>
                ))}
              </div>
              <Rule title="Utilities">Power Grid and City Water, each $150 (mortgage value $75). Rent is a multiplier of the dice roll that sent the tenant there.</Rule>
              <div style={{ margin: "12px 0 20px 0", display: "flex", flexDirection: "column", gap: 4 }}>
                {[["1 utility owned","4× dice roll"],["2 utilities owned","10× dice roll"]].map(([label, rent]) => (
                  <div key={label} style={{ display: "flex", justifyContent: "space-between", padding: "5px 12px", background: "var(--surface)", borderRadius: 0, fontSize: 12 }}>
                    <span style={{ color: "var(--text-muted)" }}>{label}</span>
                    <span style={{ color: "var(--text)", fontWeight: 700 }}>{rent}</span>
                  </div>
                ))}
              </div>
              <Rule title="No houses">You cannot build houses on railroads or utilities.</Rule>
            </div>
          )}

          {active === "Building" && (
            <div>
              <P>Once you own all properties in a color group (a monopoly), you can build houses and hotels on them during your turn.</P>
              <Rule title="Even building">You must keep all properties in a group within one house of each other. You can only build on a property that is tied for the fewest houses in the group. You can only sell from a property tied for the most.</Rule>
              <Rule title="House cost">Varies by group — $50 (Brown/Light Blue), $100 (Pink/Orange), $150 (Red/Yellow), $200 (Green/Dark Blue).</Rule>
              <Rule title="Hotel">Upgrade from 4 houses to a hotel. A hotel replaces all 4 houses and returns them to the bank. Max 1 hotel per property.</Rule>
              <Rule title="Bank supply">The bank has exactly 32 houses and 12 hotels. If the bank runs out, you must wait until another player sells before you can build more.</Rule>
              <Rule title="Hotel shortage">If the bank has no hotels but you have 4 houses, you cannot upgrade — even if you have the cash. You can keep houses on the property and earn 4-house rent in the meantime.</Rule>
              <Rule title="Selling houses">Sell at half the build price. Hotels sell back as 4 houses if the supply allows, otherwise as cash (half hotel build cost).</Rule>
              <Rule title="Mortgaged properties">You cannot build on any property in a group if any property in that group is mortgaged.</Rule>
            </div>
          )}

          {active === "Mortgaging" && (
            <div>
              <P>Mortgaging raises cash immediately but disables rent collection on that property until you lift the mortgage.</P>
              <Rule title="Mortgage value">50% of the listed price.</Rule>
              <Rule title="Lifting a mortgage">Pay the mortgage value plus 10% interest. Example: a $200 property has mortgage value $100; lifting costs $110.</Rule>
              <Rule title="No rent">A mortgaged property collects no rent. The owner badge on the board tile fades to indicate this.</Rule>
              <Rule title="No building">If any property in a color group is mortgaged, you cannot build houses on any property in that group.</Rule>
              <Rule title="Trading mortgaged properties">You can trade mortgaged properties. The new owner must pay 10% interest immediately upon receiving a mortgaged property, or pay 10% + principal to lift it.</Rule>
            </div>
          )}

          {active === "Trading" && (
            <div>
              <P>You may propose a trade to any other player on your turn (before or after rolling). Trades can include any combination of properties, cash, and Get Out of Jail Free cards.</P>
              <Rule title="When">Only the active player can initiate trades. You may propose before rolling or after rolling but before ending your turn.</Rule>
              <Rule title="What can be traded">Properties (mortgaged or not), cash, Get Out of Jail Free cards. Nothing else.</Rule>
              <Rule title="Acceptance">The recipient chooses to accept or reject. If accepted, assets transfer immediately.</Rule>
              <Rule title="No future promises">Deals involving future rent immunity or delayed payment are not enforced by the game — only immediate asset transfers are supported.</Rule>
              <Rule title="Mortgaged property in trade">The recipient of a mortgaged property owes 10% interest to the bank immediately. They can pay 10% now (keep it mortgaged) or pay 10% + principal to unmortgage it right away.</Rule>
            </div>
          )}

          {active === "Jail" && (
            <div>
              <P>You go to Jail by landing on Go To Jail, drawing a Go to Jail card, or rolling doubles three turns in a row. Being "Just Visiting" has no effect.</P>
              <Rule title="Options when in jail">Each turn in jail you choose: (1) Roll for doubles — if you roll doubles, you move that many spaces and your jail time ends. (2) Pay $50 bail before rolling — you then roll and move normally. (3) Use a Get Out of Jail Free card — play it before rolling, then roll and move normally.</Rule>
              <Rule title="Three turns">If you fail to roll doubles for three consecutive turns, you must pay the $50 bail on turn three and move.</Rule>
              <Rule title="Rent in jail">You can still collect rent, build, sell, and trade while in jail.</Rule>
              <Rule title="Late game strategy">In the late game with many developed monopolies, staying in jail is often favorable — you avoid paying rent while still collecting it.</Rule>
            </div>
          )}

          {active === "Cards" && (
            <div>
              <P>There are two card decks: Opportunity (drawn on Chance squares) and City Fund (drawn on Community Chest squares). Each deck has 16 cards and cycles in order — it reshuffles only when exhausted.</P>
              <Rule title="Drawn cards">All drawn cards are visible to all players. Card effects apply immediately.</Rule>
              <Rule title="Get Out of Jail Free">When drawn, this card is kept until used or traded. Each player can hold multiple GOOJF cards.</Rule>
              <Rule title="Card effects">Cards may move you to a specific square (including Go, Jail, or properties), pay or collect cash from the bank or other players, or grant/remove a GOOJF card.</Rule>
              <Rule title="Rent on card-moved landing">If a card moves you to an unowned or owned property, normal landing rules apply — you may buy it or owe rent.</Rule>
            </div>
          )}

          {active === "Taxes & Spaces" && (
            <div>
              <Rule title="Property Tax (square 4)">Pay $200 to the bank.</Rule>
              <Rule title="Wealth Tax (square 38)">Pay $100 to the bank.</Rule>
              <Rule title="Central Park (square 20)">Free Parking — nothing happens in ranked/official games. Private lobbies may enable a Free Parking jackpot (see House Rules).</Rule>
              <Rule title="Start (square 0)">Collect $200 when passing or landing on Start.</Rule>
              <Rule title="Jail / Just Visiting (square 10)">If sent to jail, you are moved to this square and must serve jail time. Otherwise you are Just Visiting — no effect.</Rule>
              <Rule title="Go To Jail (square 30)">Landing here sends you directly to Jail. You do not pass Start and do not collect $200.</Rule>
              <Rule title="Chance / Opportunity (squares 7, 22, 36)">Draw the top Opportunity card and follow its instructions.</Rule>
              <Rule title="Community Chest / City Fund (squares 2, 17, 33)">Draw the top City Fund card and follow its instructions.</Rule>
            </div>
          )}

          {active === "Bankruptcy" && (
            <div>
              <P>You are bankrupt when you cannot pay a debt (rent, tax, or card) even after liquidating everything you own.</P>
              <Rule title="Liquidation order">Before declaring bankruptcy you must: (1) sell all houses and hotels at half price, (2) mortgage all unmortgaged properties.</Rule>
              <Rule title="Debt to a player">All remaining assets (mortgaged properties, cash) transfer to the creditor. The creditor inherits the properties at their mortgaged state and must pay 10% interest on each or lift them.</Rule>
              <Rule title="Debt to the bank">All remaining assets return to the bank. Properties go back to the unowned pool and are available for purchase again.</Rule>
              <Rule title="Elimination">A bankrupt player is eliminated. Their turn is skipped for the rest of the game.</Rule>
            </div>
          )}

          {active === "Winning" && (
            <div>
              <Rule title="Last player standing">The game ends when all other players are bankrupt. The surviving player wins.</Rule>
              <Rule title="Ratings">All games update your Glicko-2 rating — private games, public games, and bot games all count.</Rule>
            </div>
          )}

          {active === "Auctions" && (
            <div>
              <P>An auction starts whenever a player lands on an unowned property and declines to buy it. All players — including the one who declined — may bid.</P>
              <Rule title="Starting bid">$1. Any player may open.</Rule>
              <Rule title="Open ascending">Players bid in turn. You may pass at any time. The highest bidder wins when all others have passed.</Rule>
              <Rule title="Ceiling">You should never bid above a property's true value to you. Overbidding transfers wealth to the seller (the bank). The bot, Elizabeth, computes a ceiling based on landing probability, group completion value, and blocking value.</Rule>
              <Rule title="No bids">If no player bids, the property remains unowned.</Rule>
              <Rule title="Mandatory (ranked)">In ranked queue and official-rule games, auctions are mandatory — declining a purchase always starts bidding.</Rule>
              <Rule title="Optional (private)">Private lobbies can disable auctions so skipped properties stay unowned until someone lands there again.</Rule>
            </div>
          )}

          {active === "House Rules" && (
            <div>
              <P>Ranked matchmaking always uses official tournament rules. When you create a private lobby, you can customize variants below — each is optional and designed to stay close to competitive Monopoly without breaking core balance.</P>
              <Rule title="Starting money">Each player begins with a custom amount from $500 to $10,000 (official: $1,500). Higher starting cash speeds up early trading but lengthens games; lower cash creates tighter openings.</Rule>
              <Rule title="Auction when skipping property">Official rules: declining an unowned property starts an auction among all players. Turn this off and the deed stays with the bank — a common casual variant that slows property turnover.</Rule>
              <Rule title="Free Parking jackpot">Taxes, jail fines ($50 bail), and Chance/City Fund payments to the bank accumulate in a pot. Landing on Free Parking collects the entire pool. This injects mid-game liquidity but is not used in rated games.</Rule>
              <Rule title="Double Go salary">Collect $400 instead of $200 when passing or landing on Start — a popular variant that slightly accelerates recovery from rent hits.</Rule>
              <Rule title="One hotel per monopoly">Only one hotel per color group on the board at a time (even-building still applies). Limits runaway rent on fully developed sets and keeps late-game trades meaningful.</Rule>
              <Rule title="AFK timer">How long a player can sit idle on their turn before action is taken (separate from the turn clock). Options: off, 1, 2, 5, or 10 minutes. Default private setting is 2 minutes.</Rule>
              <Rule title="AFK policy — AI until return">Elizabeth plays the AFK player&apos;s turns. When they take any action again, human control is restored. Good for friends who step away briefly.</Rule>
              <Rule title="AFK policy — Replaced by AI">The seat is permanently handed to AI for the rest of the game — the player cannot take back control. The game continues without eliminating them.</Rule>
              <Rule title="AFK policy — Removed from game">The player is eliminated (bankrupt). Ranked queue always uses this with a 2-minute timer and a temporary queue ban.</Rule>
              <p style={{ fontSize: 14, color: "var(--text-muted)", lineHeight: 1.7, marginTop: 8, marginBottom: 16 }}>
                Presets bundle common combinations: <B>Quick start</B> ($2,500), <B>Free Parking jackpot</B> (pot + $400 Go), and <B>No auctions</B>. Hosts see a summary of active rules in the lobby before the game starts.
              </p>
            </div>
          )}
        </article>
      </div>
    </main>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return <p style={{ fontSize: 14, color: "var(--text-muted)", lineHeight: 1.7, marginBottom: 16 }}>{children}</p>;
}

function B({ children }: { children: React.ReactNode }) {
  return <strong style={{ color: "var(--text)", fontWeight: 700 }}>{children}</strong>;
}

function Rule({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 14, paddingLeft: 12, borderLeft: "2px solid var(--border)" }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text)", marginBottom: 3 }}>{title}</div>
      <div style={{ fontSize: 13, color: "var(--text-muted)", lineHeight: 1.6 }}>{children}</div>
    </div>
  );
}
