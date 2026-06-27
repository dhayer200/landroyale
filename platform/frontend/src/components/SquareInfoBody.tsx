"use client";

import type { Square } from "@/lib/game/board";
import type { GameRules } from "@/lib/rulePresets";
import { CHANCE_CARDS, COMMUNITY_CHEST_CARDS, type Card } from "@/lib/game/cards";
import { deckDrawStatus, goSalaryForRules, playersInJail, taxDestinationNote } from "@/lib/game/squareInfo";

interface SquareInfoState {
  players: Array<{ name: string; inJail: boolean; isBankrupt: boolean }>;
  chanceIndex?: number;
  communityChestIndex?: number;
  freeParkingPool?: number;
  rules?: GameRules;
}

function InfoBlock({ children }: { children: React.ReactNode }) {
  return (
    <p style={{ fontSize: 11, color: "rgba(255,255,255,0.55)", lineHeight: 1.55, margin: "0 0 10px" }}>
      {children}
    </p>
  );
}

function CardDeckList({ title, done, remaining, accent }: { title: string; done: Card[]; remaining: Card[]; accent: string }) {
  return (
    <div style={{ marginTop: 4 }}>
      <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 8 }}>
        {title} · {remaining.length} left · {done.length} drawn this cycle
      </div>
      {remaining.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: accent, marginBottom: 4 }}>Up next</div>
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 10, color: "rgba(255,255,255,0.75)", lineHeight: 1.45 }}>
            {remaining.map(c => (
              <li key={c.id} style={{ marginBottom: 3 }}>{c.text}</li>
            ))}
          </ul>
        </div>
      )}
      {done.length > 0 && (
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: "rgba(255,255,255,0.35)", marginBottom: 4 }}>Already drawn</div>
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 10, color: "rgba(255,255,255,0.38)", lineHeight: 1.45 }}>
            {done.map(c => (
              <li key={c.id} style={{ marginBottom: 3, textDecoration: "line-through", textDecorationColor: "rgba(255,255,255,0.15)" }}>{c.text}</li>
            ))}
          </ul>
        </div>
      )}
      {remaining.length === 0 && done.length === 0 && (
        <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", fontStyle: "italic" }}>Deck not started yet.</div>
      )}
    </div>
  );
}

export default function SquareInfoBody({ sq, gameState }: { sq: Square; gameState: SquareInfoState }) {
  const salary = goSalaryForRules(gameState.rules);
  const taxNote = taxDestinationNote(gameState.rules, gameState.freeParkingPool);

  switch (sq.type) {
    case "jail": {
      const jailed = playersInJail(gameState.players);
      return (
        <>
          <InfoBlock>
            Landing here while free is <strong style={{ color: "rgba(255,255,255,0.85)" }}>Just Visiting</strong> — nothing happens.
            If you were sent to jail, you stay here until you roll doubles, pay $50 bail, or play a Get Out of Jail Free card.
          </InfoBlock>
          <InfoBlock>
            While jailed you cannot move, but you still collect rent, build, sell, mortgage, and trade. After three failed rolls you must pay bail and move.
          </InfoBlock>
          {jailed.length > 0 ? (
            <div style={{ fontSize: 11, color: "#fb923c", marginTop: 4 }}>
              🔒 In jail now: {jailed.map(p => p.name).join(", ")}
            </div>
          ) : (
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", fontStyle: "italic" }}>No one is in jail.</div>
          )}
        </>
      );
    }

    case "go":
      return (
        <>
          <InfoBlock>
            Each time you <strong style={{ color: "#4ade80" }}>pass or land on Start</strong>, collect <strong style={{ color: "#4ade80" }}>${salary}</strong>.
            {salary === 400 && " (Double Go salary house rule is on.)"}
          </InfoBlock>
          <InfoBlock>
            You do <strong style={{ color: "rgba(255,255,255,0.85)" }}>not</strong> collect when sent directly to jail — Go To Jail, a card, or three doubles in a row.
          </InfoBlock>
        </>
      );

    case "tax": {
      const isIncome = sq.position === 4;
      const amount = sq.taxAmount ?? (isIncome ? 200 : 100);
      return (
        <>
          <InfoBlock>
            {isIncome ? (
              <>Landing here pays <strong style={{ color: "#f87171" }}>${amount} Property Tax</strong> (income tax) to the bank immediately.</>
            ) : (
              <>Landing here pays <strong style={{ color: "#f87171" }}>${amount} Wealth Tax</strong> (luxury tax) to the bank immediately.</>
            )}
          </InfoBlock>
          {taxNote && <InfoBlock>{taxNote}</InfoBlock>}
        </>
      );
    }

    case "chance": {
      const { done, remaining } = deckDrawStatus(CHANCE_CARDS, gameState.chanceIndex ?? 0);
      return (
        <>
          <InfoBlock>
            Landing on any <strong style={{ color: "#fb923c" }}>Chance</strong> square draws the next Opportunity card. The deck cycles in order — when empty it starts over.
          </InfoBlock>
          <CardDeckList title="Opportunity deck" done={done} remaining={remaining} accent="#fb923c" />
        </>
      );
    }

    case "community_chest": {
      const { done, remaining } = deckDrawStatus(COMMUNITY_CHEST_CARDS, gameState.communityChestIndex ?? 0);
      return (
        <>
          <InfoBlock>
            Landing on any <strong style={{ color: "#60a5fa" }}>Community Chest</strong> square draws the next City Fund card. The deck cycles in order — when empty it starts over.
          </InfoBlock>
          <CardDeckList title="City Fund deck" done={done} remaining={remaining} accent="#60a5fa" />
        </>
      );
    }

    case "go_to_jail":
      return (
        <InfoBlock>
          Landing here sends you straight to jail. You do <strong style={{ color: "rgba(255,255,255,0.85)" }}>not</strong> pass Start and do not collect ${salary}.
        </InfoBlock>
      );

    case "free_parking": {
      const pool = gameState.freeParkingPool ?? 0;
      const jackpot = (gameState.rules?.freeParkingJackpot) ?? false;
      return (
        <InfoBlock>
          {jackpot && pool > 0
            ? <>Free Parking jackpot is active — landing here collects the pot (<strong style={{ color: "#fbbf24" }}>${pool.toLocaleString()}</strong> right now).</>
            : jackpot
              ? "Free Parking jackpot is active — taxes and fines pool here until someone lands on this square."
              : "Official rules: nothing happens on Free Parking."}
        </InfoBlock>
      );
    }

    default:
      return null;
  }
}
