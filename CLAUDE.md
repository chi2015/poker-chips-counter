# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # Start dev server on port 3000
npm run build    # Production build → dist/
npm run preview  # Preview production build locally
npm test         # Engine tests (plain Node script, no dependencies)
```

No linter is configured. Node here is v16: no `node:test`, no `structuredClone`.

## Architecture

React + Vite SPA. No backend — fully client-side with localStorage persistence (`poker_chips_counter_state`).

**Navigation** is screen-based (not a router library). `App.jsx` renders one screen at a time based on `currentScreen` in global state: `home` → `tableSetup` → `playerSetup` → `game`.

**Poker rules** live in [src/engine/](src/engine/) — pure JS, no React, covered by [src/engine/poker.test.js](src/engine/poker.test.js) (including a random-play chip-conservation test). Change rules there, never in components.
- [poker.js](src/engine/poker.js) — table/players, button and blinds (dead button rule), betting (min raise, short all-ins that don't reopen raising, uncalled bets returned), streets, showdown awards with odd chips, eliminations and places. Every command takes a table and returns a new one, or the same object if the command is illegal.
- [pots.js](src/engine/pots.js) — main and side pots from each player's `committed` chips.
- [blinds.js](src/engine/blinds.js) — blind ladder and the pausable level clock.

**State management** is [src/store/gameStore.jsx](src/store/gameStore.jsx): a React Context + `useReducer` that routes actions (`PLAYER_ACTION`, `DEAL_NEXT`, `AWARD_POTS`, `NEXT_HAND`, `SET_CLOCK_RUNNING`, `UNDO`, …) to the engine, keeps a per-table undo `history`, and migrates tables saved before the engine rewrite (no `schema`). Components call `useGame()` / `useCurrentTable()`; `useNow()` ticks for the clock.

**State shape:** `{ tables: Table[], currentTableId, currentScreen }`.

**Table shape (key fields):**
- `ante` — `'none'` or `'bb'` (big blind ante: the BB also posts an ante of one BB after the blind; dead money for the main pot, kept in the player's `ante`, not in `bet`/`committed`)
- `mode` — `'timer'` (levels of `levelMinutes`, `clock`) or `'orbit'` (level up once every live player paid the BB, tracked in `orbitBigBlinds`); `startBlinds`, `levelIndex`
- `players[]` — seating order, never shortened: busted players stay with `status: 'out'` so the button can move over empty seats. Each has `chips`, `bet` (this street), `committed` (this hand), `status` (`'active'|'allin'|'folded'|'out'`), `hasActed`, `actedAgainst`, `place`
- `status` — `'setup'|'playing'|'finished'`
- `hand` — `stage` (`'preflop'|'flop'|'turn'|'river'|'showdown'|'done'`), `buttonSeat`/`sbSeat`/`bbSeat`, `deadSmallBlind`, `deadButton`, `sb`/`bb`/`ante`, `currentBet`, `lastRaise`, `toAct` (seat index, `null` when the betting round is over), `results`, `eliminated`

Pots are never stored: derive them with `handPots(table)`. Level changes take effect at the start of the next hand.

## Versioning

Every change that reaches users bumps the app version (`MAJOR.MINOR.PATCH`). Pick the level by the size of the change:

- **Patch** — third number, e.g. `1.4.2` → `1.4.3`. Small changes: bug fixes, text or style tweaks, small UI adjustments, refactors, dependency updates.
- **Minor** — second number, patch resets: `1.4.2` → `1.5.0`. Bigger changes: a new feature, screen, mode or option, or a noticeable change in behaviour.
- **Major** — first number, the others reset: `1.4.2` → `2.0.0`. Only for huge changes: a rewrite, a complete redesign, or a change that breaks saved data or file formats. Ask the user before a major bump.

Rules:

- Bump with `npm version patch|minor|major --no-git-tag-version`. It updates `package.json` and `package-lock.json` (both the top-level `version` and `packages[""].version`) together. Don't edit the numbers by hand, and don't let the two files disagree.
- Bump once per task, at the end, at the highest level the task reached. If this task already bumped the version, don't bump again for follow-up fixes in the same task.
- No bump for changes that don't touch the built app: `CLAUDE.md`, `README.md`, comments, tooling-only config.
- The version is shown in the bottom of the home screen ("Version x.y.z", in `src/components/Home/Home.jsx`). It comes from `__APP_VERSION__`, which `vite.config.js` defines from `package.json`. Never hard-code the number anywhere else.
- Mention the new version in the commit message and in the summary to the user.
