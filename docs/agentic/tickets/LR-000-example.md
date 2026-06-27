---
id: LR-000
title: Example ticket (Kapare template)
tier: 2
status: example
---

## Problem

Staff players see no feedback when the WebSocket disconnects — they think the game is frozen.

## User stories

**US-A:** As a player, when my connection drops, I see a reconnect banner and can rejoin my seat without refreshing manually.

## Acceptance criteria

- [ ] Disconnect shows visible banner within 2s
- [ ] Reconnect restores seat + game state from server snapshot
- [ ] No duplicate seat on reconnect
- [ ] `npm run pre-ship` passes

## Tier rationale

T2 — UI + existing WS hook; no new domain rules. Use 6-step lite (Challenger inline in plan).

## Kapare checklist (lite)

- [ ] Slice — this ticket
- [ ] Plan — `docs/agentic/work/LR-000/plan.md`
- [ ] Build — implement
- [ ] Verify — pre-ship + manual smoke
- [ ] Ship — PR when user asks

## Challenger notes (inline for T2)

- What if secret expired? → show lobby rejoin link
- What if game ended while disconnected? → redirect to review/history
