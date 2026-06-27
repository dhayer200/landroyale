# Land Royale Onboarding Guide

Welcome to Land Royale! This guide covers the entire stack, architecture, and how to develop on this project.

## SDLC (Kapare workflow)

All development follows the **Kapare pipeline** in **[deep-onboarding.md](./deep-onboarding.md)** (canonical copy at `~/brain/projects/deep-onboarding.md`).

| Doc | Purpose |
|-----|---------|
| [deep-onboarding.md](./deep-onboarding.md) | 13-step workflow, tiers T0–T4, human gates |
| [docs/DEEP-START.md](./docs/DEEP-START.md) | Day-one commands for this repo |
| [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) | pre-ship, branches, testing, deploy |
| [docs/agentic/tickets/](./docs/agentic/tickets/) | Tickets (`LR-NNN`) |

```bash
cd platform/frontend
npm run setup:hooks    # once per clone
npm run feature -- LR-012-my-feature
npm run dev
npm test
npm run pre-ship       # before PR / claiming done
```

Do **not** commit, push, or deploy unless explicitly asked.

## Project Overview

**Land Royale** (landroyale.com) is a competitive online Monopoly game with AI opponent (Elizabeth). Every game is rated, with replay analysis, property trading, and full accounting ledgers.

- **Live**: https://landroyale.com (fronted by Railway)
- **Repo**: https://github.com/dhayer200/landroyale
- **Current branch**: `2026-06-26-oxkj`
- **Tech Stack**: Next.js 15 (frontend) + FastAPI (backend) + PostgreSQL (data)

---

## Architecture

### Tech Stack

| Layer | Tech | Purpose |
|-------|------|---------|
| **Frontend** | Next.js 15 App Router, TypeScript, Tailwind | Game UI, player dashboard, replay viewer |
| **Backend** | FastAPI (Python), WebSockets | Game engine, real-time sync, bot moves |
| **Database** | PostgreSQL (Neon) | Game state, user profiles, ratings |
| **Deployment** | Railway | Production app hosting |
| **Auth** | Clerk (optional) | User management (not required for gameplay) |

### Directory Structure

```
landroyale/
├── platform/
│   ├── frontend/                    # Next.js app (deployed to Railway)
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── page.tsx        # Homepage
│   │   │   │   ├── game/[gameId]/  # Main game page
│   │   │   │   ├── rules/          # Rules page
│   │   │   │   ├── layout.tsx      # Root layout
│   │   │   │   └── globals.css     # Theme vars (indigo accent, no borders)
│   │   │   ├── components/
│   │   │   │   ├── GameBoard.tsx   # Board UI + player list (floating windows)
│   │   │   │   ├── FloatingWindow.tsx  # Draggable/resizable windows
│   │   │   │   └── ThemeToggle.tsx
│   │   │   └── lib/
│   │   │       ├── game/
│   │   │       │   ├── board.ts    # 40 squares, property metadata, rent tables
│   │   │       │   ├── engine.ts   # Action labels, game rules
│   │   │       │   └── types.ts    # GameState, PlayerState, TradeOffer types
│   │   │       ├── playerColors.ts # Seat → color mapping
│   │   │       └── useGameSocket.ts # WebSocket hook
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── next.config.js
│   │   └── Dockerfile
│   │
│   └── backend/                    # FastAPI backend (Python)
│       ├── app/
│       │   ├── main.py            # FastAPI app + WebSocket server
│       │   ├── game/
│       │   │   └── session.py      # Game loop, turn logic, bot AI
│       │   └── api/
│       │       ├── games/
│       │       ├── lobbies/
│       │       └── leaderboard/
│       ├── engine/                # Monopoly rules engine
│       │   ├── board.py
│       │   ├── game.py
│       │   ├── rules.py
│       │   └── cards.py
│       ├── math/
│       │   └── [bot math modules]
│       ├── requirements.txt
│       ├── Dockerfile
│       └── .env                   # (gitignored) DB credentials, API keys
│
├── ONBOARDING.md                 # This file
├── GAME_OVERVIEW.md              # Full game rules & features
└── .CLAUDE.md                    # (root) Global Claude rules
```

---

## Local Development

### Prerequisites

- **Node.js 18+** (frontend)
- **Python 3.11+** (backend)
- **PostgreSQL 16** (local or Neon)
- **Railway CLI** (deployment; optional for local dev)

### Setup

#### 1. Clone & Install

```bash
git clone <repo>
cd landroyale/platform/frontend
npm install

cd ../backend
pip install -r requirements.txt
```

#### 2. Environment Variables

**Frontend**: Create `.env.local` in `platform/frontend/`:
```env
NEXT_PUBLIC_WS_URL=ws://localhost:3000
```

**Backend**: Create `platform/backend/.env`:
```env
DATABASE_URL=postgresql://user:pass@localhost:5432/landroyale
CLERK_SECRET_KEY=<optional>
```

#### 3. Start Backend

```bash
cd platform/backend
python main.py
# Runs on http://localhost:8000 with WebSocket on ws://localhost:3000
```

#### 4. Start Frontend

```bash
cd platform/frontend
npm run dev
# Runs on http://localhost:3000
# Use NEXT_PUBLIC_WS_URL=ws://localhost:3000 to connect to local backend
```

#### 5. Database Setup

```bash
psql postgresql://user:pass@localhost:5432/landroyale < migrations/0001_init.sql
# (Migrations auto-run on backend startup)
```

---

## Game Loop & Architecture

### Real-Time Sync

All game state flows through **WebSockets**:

1. **Player action** → Frontend sends WebSocket message to backend
2. **Backend processes** → Game engine updates state
3. **Server broadcasts** → All players receive new state + log events
4. **Frontend renders** → UI updates atomically

**WebSocket messages** (from frontend to backend):
```typescript
send("roll_dice")
send("buy_property", { position: 3 })
send("trade_create", { toSeat: 1, offered: [...], requested: [...] })
send("set_bot_speed", { level: "slow" })  // "fast" | "normal" | "slow" | "very_slow"
```

### Game State Flow

```
GameState (from server):
├── turnNumber: number            # Current turn (0-indexed)
├── currentSeat: number           # Whose turn
├── turnPhase: string             # "pre_roll" | "post_roll" | "auction" | "pending_payment" | etc.
├── players: PlayerState[]
│   ├── seatIndex, name, cash, position
│   ├── properties: number[]      # Owned property positions
│   ├── houses: Record<pos, count>
│   ├── mortgaged: number[]
│   └── goojfCards: number
├── ownership: Record<pos, seatIndex>  # Who owns each square
├── lastRoll: [d1, d2] | null
├── isOver: boolean
├── winnerSeat: number | null
└── pendingTrades: TradeOffer[]
```

---

## Key Features & Recent Changes

### 1. **Floating Windows** (New)

Trade offers and ledgers open as draggable, resizable windows instead of fixed panels.

**Implementation**:
- `FloatingWindow.tsx`: Reusable draggable window component
- `page.tsx`: Renders trade windows in `openTradeWindows` array
- Properties in trade windows are clickable → highlight on board

**Files**:
- `src/components/FloatingWindow.tsx`
- `src/app/game/[gameId]/page.tsx` (lines ~900-1050 for trade windows, ~1356+ for ledger)

### 2. **Game Ledger** (Accounting)

Full debit/credit ledger for each player. Shows only money-moving events (rent, buy, build, tax, etc.). No auction bids or narrative fluff.

**Types**:
```typescript
interface LedgerEntry { desc: string; debit?: number; credit?: number }
interface LedgerDay { turn: number; playerName: string; d1: number; d2: number; entries: LedgerEntry[] }
```

**Function**: `parseLedgerEntry(text: string)` — filters log text into structured entries.

**Files**:
- `src/app/game/[gameId]/page.tsx` (lines 82-110 for parser, ~1356+ for floating ledger)

### 3. **Game Log** (Restored)

Simple scrolling text log in left sidebar (replaced full-screen ledger). Shows all events in chronological order.

**Files**:
- `src/app/game/[gameId]/page.tsx` (lines 550-570)

### 4. **Bot Speed Control**

Slow down bot turns: ⚡ Turbo / ⏱ Normal / 🐢 Slow / 🔬 Study

**Implementation**:
```typescript
// Frontend: send bot speed command
send("set_bot_speed", { level: "slow" })

// Backend: session.py sets _bot_turn_delay & _bot_event_delay
```

**Files**:
- Frontend: `src/app/game/[gameId]/page.tsx` (lines ~1150-1170)
- Backend: `app/game/session.py` (`handle_action` method)

### 5. **Property Inspector**

Right-side panel: click any square to see full property details.

**Features**:
- Rent table with current level highlighted
- Color group badge (accessibility)
- MSRP, mortgage values
- "Trade for [property]" button
- Owner & paid price tracking

**Files**:
- `src/app/game/[gameId]/page.tsx` (lines 720-890)

### 6. **Keyboard Shortcuts** (Planned)

Not yet implemented. When ready:
- Space: Roll dice / continue
- Enter: Send trade offer / confirm auction bid
- Escape: Close modal/panel
- E: End turn
- B: Buy property
- P: Open player ledger
- etc.

---

## Color Theme & Styling

**Global CSS Variables** (`globals.css`):
- `--accent: #6366f1` (indigo, replaces gold)
- `--bg: #0d0f14` (near-black dark mode)
- `--surface: #141720` (card background)
- `--text: #e2e5f0` (off-white)
- No rounded borders anywhere except circles (`border-radius: 0` globally)

**Fonts**:
- Sans: Space Grotesk (everywhere)
- Serif: Removed (was Playfair Display)

---

## Deployment

### To Railway (Current)

```bash
cd platform/frontend
railway up

# Deploys to production environment, builds with next.js Docker
# Live at: https://landroyale-app-production.up.railway.app
```

**Build args** (in Dockerfile):
```dockerfile
ARG NEXT_PUBLIC_WS_URL=wss://landroyale.com
```

Automatically set during `railway up`.

### Environment Setup on Railway

- **Project**: landroyale
- **Service**: landroyale-app
- **Environment**: production
- **Database**: PostgreSQL service in same project
- **Domain**: landroyale-app-production.up.railway.app (custom domain: landroyale.com)

---

## Development Workflow

See **[docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md)** for Kapare SDLC (feature branches, pre-ship, tiers, tickets).

### Making a Change (summary)

1. **Create ticket** `docs/agentic/tickets/LR-NNN-short-name.md` + tier
2. **Branch:** `cd platform/frontend && npm run feature -- LR-NNN-short-name`
3. **Edit** `platform/frontend/src/` (live app) or `engine/` / `bot/` (Python)
4. **Test:** `npm test` (T3+); `npm run soak` for engine rules
5. **Verify:** `npm run pre-ship`
6. **Commit / PR / deploy** — only when user asks

### Common Tasks

#### Add a button to the game page

1. Open `src/app/game/[gameId]/page.tsx`
2. Find the section where you want the button (e.g., around line 1100 for options menu)
3. Add JSX:
   ```tsx
   <button onClick={() => { /* handler */ }}
     style={{ padding: "10px", cursor: "pointer", background: "...", /* styles */ }}>
     Button text
   </button>
   ```
4. Type-check: `npx tsc --noEmit`
5. Test locally: `npm run dev`
6. Deploy: `railway up`

#### Change a property rent value

1. Open `src/lib/game/board.ts`
2. Find the property in the BOARD array (indexed 0-39)
3. Modify the `rent` array: `rent: [40, 120, 360, 1000, 1200, 1400]`
4. Changes apply to game engine immediately (no backend restart needed)

#### Add a new keyboard shortcut

1. Open `src/app/game/[gameId]/page.tsx`
2. Find the keyboard shortcuts `useEffect` (around line 410)
3. Add a case in the `onKey` function:
   ```tsx
   if (e.key === "R" && isReviewing) {
     setHistoryIndex(null);  // Return to live
   }
   ```
4. Type-check & deploy

---

## Game Rules (TL;DR)

- **40 squares**: 22 properties (8 color groups), 4 railroads, 2 utilities, corners, chance/chest, taxes
- **Starting cash**: $1,500
- **Rent**: varies by property type and development level
- **Building**: even building rule (must build evenly across color group)
- **Auction**: mandatory when declining to buy; open ascending from $1
- **Jail**: 3 turns to escape (roll doubles, pay $50, or use GOOJF card)
- **Bankruptcy**: liquidate assets and forfeit to creditor or bank
- **Monopoly**: owning all properties in a color group unlocks building

**Full rules**: See `GAME_OVERVIEW.md`

---

## Debugging Tips

### WebSocket not connecting?

Check `NEXT_PUBLIC_WS_URL` in `.env.local`. Should match backend address.

```bash
# Local dev:
NEXT_PUBLIC_WS_URL=ws://localhost:3000

# Production (Railway):
NEXT_PUBLIC_WS_URL=wss://landroyale.com
```

### Bot moves aren't working?

Check backend logs: `railway logs --service landroyale-app`

Bot decisions happen in `session.py`. Look for Elizabeth's logic in `_maybe_bot_turn()`.

### Floating window not dragging?

Dragging is handled in `FloatingWindow.tsx` (lines 35-65). Make sure you're clicking the **title bar**, not buttons inside it.

### Type errors on build?

```bash
npx tsc --noEmit
# Shows all TS errors. Fix them before pushing.
```

### State out of sync?

WebSocket state is single-source-of-truth. If frontend looks wrong:
1. Check browser console for errors
2. Check backend logs: `railway logs --service landroyale-app`
3. Refresh the page (state reloads from server)

---

## Important Files

| File | Purpose |
|------|---------|
| `src/app/game/[gameId]/page.tsx` | Main game page, all UI logic, ledger, keyboard shortcuts |
| `src/components/GameBoard.tsx` | Board rendering, player list, floating windows |
| `src/components/FloatingWindow.tsx` | Draggable/resizable window component |
| `src/lib/game/board.ts` | 40 squares, property metadata, rent tables |
| `src/lib/game/engine.ts` | Action labels, game rules, validation |
| `src/lib/game/types.ts` | TypeScript interfaces (GameState, PlayerState, etc.) |
| `platform/backend/app/game/session.py` | Game loop, bot AI, turn logic |
| `platform/backend/app/game/main.py` | FastAPI app, WebSocket server |
| `GAME_OVERVIEW.md` | Full game rules & features |

---

## Common Gotchas

1. **Don't use `Set` in React state** — use arrays. Sets cause rendering bugs.
2. **All inline styles** — no CSS files (except globals.css for theme). Modify JSX `style` props directly.
3. **No rounded borders** — `border-radius: 0` everywhere except circles (`border-radius: "50%"`).
4. **Short names on board, full names elsewhere** — `sq.shortName` for board tiles, `sq.name` for modals/ledger.
5. **Confirmation dialogs** — use `confirmAct(msg, action, params)` helper for destructive actions.
6. **Git commits without Co-Authored-By** — global rule in `/Users/mbp/CLAUDE.md`.

---

## Next Steps (Planned)

- [ ] Implement keyboard shortcuts (Space, Enter, Escape, E, B, P, etc.)
- [ ] Add "Make Confirmation Optional" setting
- [ ] Implement leaderboard page
- [ ] Add game replay analysis (move accuracy scoring)
- [ ] Deploy IP rename (rename properties from Monopoly → fictional city)
- [ ] Implement 2v2 team mode

---

## Contact & Questions

If stuck:
1. Check `GAME_OVERVIEW.md` for rules
2. Search files for similar patterns (grep)
3. Check Railway logs: `railway logs --service landroyale-app`
4. Read `CLAUDE.md` for global conventions

Good luck! 🎲
