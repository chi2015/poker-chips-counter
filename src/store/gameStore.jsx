import React, { createContext, useContext, useReducer, useEffect, useState } from 'react'
import { saveState, loadState } from '../utils/localStorage.js'
import * as poker from '../engine/poker.js'

// App state: { tables, currentTableId, currentScreen }.
// All poker rules live in src/engine; this file only routes actions to the
// engine, keeps an undo history per table, and persists to localStorage.

const UNDO_LIMIT = 50

function createInitialState() {
  return {
    tables: [],
    currentTableId: null,
    currentScreen: 'home', // 'home' | 'tableSetup' | 'playerSetup' | 'game'
  }
}

// ─── Table updates and undo ──────────────────────────────────────────────────

function stripHistory(table) {
  const { history, ...core } = table
  return core
}

/**
 * Run an engine command on the current table. With `undoable`, the table as it
 * was before is pushed onto its undo history (only if the command changed it).
 */
function updateCurrentTable(state, command, undoable = false) {
  return {
    ...state,
    tables: state.tables.map(table => {
      if (table.id !== state.currentTableId) return table
      const before = stripHistory(table)
      const after = command(before)
      if (after === before) return table
      const history = table.history ?? []
      return {
        ...after,
        history: undoable ? [...history, before].slice(-UNDO_LIMIT) : history,
      }
    }),
  }
}

function undo(table) {
  const history = table.history ?? []
  if (history.length === 0) return table
  const previous = history[history.length - 1]
  // The level clock is real time: undo never winds it back.
  return { ...previous, clock: table.clock, history: history.slice(0, -1) }
}

// ─── Reducer ─────────────────────────────────────────────────────────────────

export function gameReducer(state, action) {
  const p = action.payload ?? {}

  switch (action.type) {
    case 'NAVIGATE':
      return { ...state, currentScreen: p }

    case 'CREATE_TABLE': {
      const table = poker.createTable(p)
      return {
        ...state,
        tables: [...state.tables, table],
        currentTableId: table.id,
        currentScreen: 'playerSetup',
      }
    }

    case 'OPEN_TABLE': {
      const table = state.tables.find(t => t.id === p)
      if (!table) return state
      return {
        ...state,
        currentTableId: table.id,
        currentScreen: table.status === 'setup' ? 'playerSetup' : 'game',
      }
    }

    case 'DELETE_TABLE': {
      const isCurrent = state.currentTableId === p
      return {
        ...state,
        tables: state.tables.filter(t => t.id !== p),
        currentTableId: isCurrent ? null : state.currentTableId,
        currentScreen: isCurrent ? 'home' : state.currentScreen,
      }
    }

    case 'ADD_PLAYER':
      return updateCurrentTable(state, t => poker.addPlayer(t, p.name, p.chips))

    case 'REMOVE_PLAYER':
      return updateCurrentTable(state, t => poker.removePlayer(t, p.playerId))

    case 'START_GAME': {
      const next = updateCurrentTable(state, t => poker.startTournament(t, p.now))
      return next === state ? state : { ...next, currentScreen: 'game' }
    }

    case 'PLAYER_ACTION':
      return updateCurrentTable(state, t => poker.act(t, p), true)

    case 'DEAL_NEXT':
      return updateCurrentTable(state, t => poker.dealNextStreet(t), true)

    case 'AWARD_POTS':
      return updateCurrentTable(state, t => poker.awardPots(t, p.selections), true)

    case 'NEXT_HAND':
      return updateCurrentTable(state, t => poker.startHand(t, p.now), true)

    case 'SET_CLOCK_RUNNING':
      return updateCurrentTable(state, t => poker.setClockRunning(t, p.running, p.now))

    case 'UNDO':
      return {
        ...state,
        tables: state.tables.map(t => (t.id === state.currentTableId ? undo(t) : t)),
      }

    default:
      return state
  }
}

// ─── Saved data from before the engine rewrite ───────────────────────────────

/**
 * Tables saved before the engine rewrite (no `schema`) are converted: the
 * players keep their chips, any chips still in an unfinished pot go back to the
 * players who put them in, and play resumes with a new hand, the button
 * moving on from where it was.
 */
export function migrateTable(old, now) {
  if (old.schema === poker.SCHEMA) return old
  const levelMinutes = Number(old.levelDurationMinutes) || 0
  const t = poker.createTable({
    name: old.name,
    buyIn: old.buyIn,
    smallBlind: old.smallBlind,
    bigBlind: old.bigBlind,
    mode: levelMinutes > 0 ? 'timer' : 'orbit',
    levelMinutes,
  })
  t.id = old.id

  const oldPlayers = old.players ?? []
  const pot = Math.max(0, Number(old.pot) || 0)
  const totalBets = oldPlayers.reduce((s, pl) => s + (pl.totalBet || 0), 0)
  const refunds = oldPlayers.map(pl => (totalBets > 0 ? Math.floor(((pl.totalBet || 0) * pot) / totalBets) : 0))
  const firstBettor = oldPlayers.findIndex(pl => pl.totalBet > 0)
  if (firstBettor !== -1) refunds[firstBettor] += pot - refunds.reduce((s, r) => s + r, 0)

  t.players = oldPlayers.map((pl, i) => ({
    ...poker.createPlayer(pl.name, (Number(pl.chips) || 0) + refunds[i]),
    id: pl.id,
  }))
  if (!old.gameStarted) return t

  t.players.forEach(pl => { if (pl.chips <= 0) pl.status = 'out' })
  const alive = t.players.filter(pl => pl.status !== 'out')
  if (alive.length < 2) {
    t.status = 'finished'
    t.winnerId = alive[0]?.id ?? null
    if (alive[0]) alive[0].place = 1
    return t
  }

  t.status = 'playing'
  t.clock = levelMinutes > 0 ? { elapsedMs: 0, runningSince: now } : null
  const seat = flag => oldPlayers.findIndex(pl => pl[flag])
  const bbSeat = seat('isBigBlind')
  if (bbSeat !== -1) {
    const buttonSeat = Math.max(0, seat('isDealer'))
    const sbSeat = seat('isSmallBlind') !== -1 ? seat('isSmallBlind') : buttonSeat
    t.hand = { number: 0, stage: 'done', buttonSeat, sbSeat, bbSeat }
  }
  return poker.startHand(t, now)
}

function loadInitialState() {
  const saved = loadState()
  if (!saved || !Array.isArray(saved.tables)) return createInitialState()
  const now = Date.now()
  const tables = saved.tables.flatMap(t => {
    try {
      return [migrateTable(t, now)]
    } catch (err) {
      console.error('Dropping a saved table that could not be converted:', err)
      return []
    }
  })
  const current = tables.find(t => t.id === saved.currentTableId)
  return {
    tables,
    currentTableId: current ? current.id : null,
    currentScreen: current ? saved.currentScreen : 'home',
  }
}

// ─── Context and hooks ───────────────────────────────────────────────────────

const GameContext = createContext(null)

export function GameProvider({ children }) {
  const [state, dispatch] = useReducer(gameReducer, undefined, loadInitialState)

  useEffect(() => {
    saveState(state)
  }, [state])

  return <GameContext.Provider value={{ state, dispatch }}>{children}</GameContext.Provider>
}

export function useGame() {
  const ctx = useContext(GameContext)
  if (!ctx) throw new Error('useGame must be used within GameProvider')
  return ctx
}

export function useCurrentTable() {
  const { state } = useGame()
  return state.tables.find(t => t.id === state.currentTableId) || null
}

/** Current time, re-rendering every `intervalMs` while `active`. */
export function useNow(active = true, intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return undefined
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [active, intervalMs])
  return now
}
