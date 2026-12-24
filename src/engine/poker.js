// Tournament and hand logic (No-Limit Hold'em MTT rules). Pure functions, no React.
//
// Every exported "command" takes a table and returns a new table; the input is
// never mutated. Invalid commands return the table unchanged.
//
// Player: { id, name, chips, bet, committed, status, hasActed, actedAgainst,
//           startChips, place, bustedInHand }
//   bet        — chips put in on the current street
//   committed  — chips put in during the whole hand (bet included)
//   ante       — big blind ante posted this hand: dead money for the main pot,
//                not part of bet/committed
//   status     — 'active' | 'allin' | 'folded' | 'out'
//   hasActed / actedAgainst — whether the player has acted this street, and the
//                bet level they last responded to (decides whether a short
//                all-in reopens raising for them)
//
// The players array is the seating order and is never shortened during the
// tournament: eliminated players stay in their seats with status 'out', so the
// button and blinds can move past empty seats (dead button rule).

import { buildPots, potTotal } from './pots.js'
import { blindsForLevel, clockStatus, createClock, pauseClock, resumeClock } from './blinds.js'

export const SCHEMA = 2
export const STAGES = ['preflop', 'flop', 'turn', 'river']

const clone = value => JSON.parse(JSON.stringify(value))
const isAlive = p => p.status !== 'out'
const inHand = p => p.status === 'active' || p.status === 'allin'

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2)
}

/** Index of the next seat after `from` (clockwise, wrapping) that matches, or -1. */
function nextSeat(players, from, match) {
  const n = players.length
  for (let k = 1; k <= n; k++) {
    const i = (((from + k) % n) + n) % n
    if (match(players[i], i)) return i
  }
  return -1
}

// ─── Table setup ─────────────────────────────────────────────────────────────

/**
 * mode: 'timer' — blinds go up every `levelMinutes` of the level clock;
 *       'orbit' — blinds go up after every live player has paid the big blind once.
 * ante: 'none' | 'bb' — with 'bb' the big blind also posts an ante of one big
 *       blind for the whole table (big blind ante).
 */
export function createTable({ name, buyIn, smallBlind, bigBlind, mode, levelMinutes, ante }) {
  return {
    schema: SCHEMA,
    id: generateId(),
    name,
    buyIn: Number(buyIn),
    mode: mode === 'timer' ? 'timer' : 'orbit',
    levelMinutes: mode === 'timer' ? Math.max(1, Number(levelMinutes) || 1) : 0,
    startBlinds: { sb: Number(smallBlind), bb: Number(bigBlind) },
    ante: ante === 'bb' ? 'bb' : 'none',
    levelIndex: 0,
    clock: null,
    orbitBigBlinds: [], // ids of players who paid the BB at the current level (orbit mode)
    players: [],
    status: 'setup', // 'setup' | 'playing' | 'finished'
    hand: null,
    winnerId: null,
  }
}

export function createPlayer(name, chips) {
  return {
    id: generateId(),
    name,
    chips: Number(chips),
    bet: 0,
    committed: 0,
    ante: 0,
    status: 'active',
    hasActed: false,
    actedAgainst: 0,
    startChips: Number(chips),
    place: null,
    bustedInHand: null,
  }
}

export function addPlayer(table, name, chips) {
  if (table.status !== 'setup') return table
  return { ...table, players: [...table.players, createPlayer(name, chips)] }
}

export function removePlayer(table, playerId) {
  if (table.status !== 'setup') return table
  return { ...table, players: table.players.filter(p => p.id !== playerId) }
}

export function startTournament(table, now) {
  if (table.status !== 'setup' || table.players.filter(p => p.chips > 0).length < 2) return table
  const t = clone(table)
  t.status = 'playing'
  t.levelIndex = 0
  t.orbitBigBlinds = []
  t.clock = t.mode === 'timer' ? createClock(now) : null
  t.players.forEach(p => { if (p.chips <= 0) p.status = 'out' })
  return startHand(t, now)
}

// ─── Levels ──────────────────────────────────────────────────────────────────

/** Ante posted by the big blind at the given blinds (0 without ante). */
export function anteFor(table, blinds) {
  return table.ante === 'bb' ? blinds.bb : 0
}

/** Blinds and ante currently in play (or for the first hand, before it starts). */
export function currentBlinds(table) {
  const blinds = table.hand
    ? { sb: table.hand.sb, bb: table.hand.bb }
    : blindsForLevel(table.startBlinds, table.levelIndex)
  return { ...blinds, ante: table.hand ? table.hand.ante ?? 0 : anteFor(table, blinds) }
}

/** The level the next hand will be played at. */
export function upcomingLevel(table, now) {
  if (table.mode === 'timer') {
    return Math.max(table.levelIndex, clockStatus(table.clock, table.levelMinutes, now).level)
  }
  const alive = table.players.filter(isAlive)
  const orbitDone = alive.length > 0 && alive.every(p => table.orbitBigBlinds.includes(p.id))
  return orbitDone ? table.levelIndex + 1 : table.levelIndex
}

/** Orbit mode: how many more hands until every live player has paid the BB. */
export function handsLeftInOrbit(table) {
  return table.players.filter(p => isAlive(p) && !table.orbitBigBlinds.includes(p.id)).length
}

export function setClockRunning(table, running, now) {
  if (!table.clock || table.status !== 'playing') return table
  return { ...table, clock: running ? resumeClock(table.clock, now) : pauseClock(table.clock, now) }
}

// ─── Button and blinds ───────────────────────────────────────────────────────

/**
 * Seats of the button, small blind and big blind for the next hand.
 *
 * Dead button rule (TDA): the big blind always moves to the next live player, so
 * nobody misses a big blind; the small blind goes to the seat that had the big
 * blind, and the button to the seat that had the small blind. If those seats are
 * now empty, the hand is played with a dead small blind and/or a dead button.
 * Heads-up, the button posts the small blind and the other player the big blind,
 * with the big blind still moving to the next player.
 */
export function nextPositions(players, prevHand) {
  const alive = players.map((p, i) => (isAlive(p) ? i : -1)).filter(i => i !== -1)
  if (alive.length < 2) return null
  const nextAlive = from => nextSeat(players, from, isAlive)

  if (!prevHand) {
    const button = alive[0]
    if (alive.length === 2) return { buttonSeat: button, sbSeat: button, bbSeat: alive[1] }
    return { buttonSeat: button, sbSeat: alive[1], bbSeat: alive[2] }
  }

  const bbSeat = nextAlive(prevHand.bbSeat)
  if (alive.length === 2) {
    const other = nextAlive(bbSeat)
    return { buttonSeat: other, sbSeat: other, bbSeat }
  }
  return { buttonSeat: prevHand.sbSeat, sbSeat: prevHand.bbSeat, bbSeat }
}

/** The ante is dead money: it leaves the stack but is not part of the bet. */
function postAnte(player, amount) {
  const paid = Math.min(amount, player.chips)
  player.chips -= paid
  player.ante += paid
  if (player.chips === 0) player.status = 'allin'
  return paid
}

function post(player, amount) {
  const paid = Math.min(amount, player.chips)
  player.chips -= paid
  player.bet += paid
  player.committed += paid
  if (player.chips === 0) player.status = 'allin'
  return paid
}

export function startHand(table, now) {
  if (table.status !== 'playing') return table
  if (table.hand && table.hand.stage !== 'done') return table
  const t = clone(table)

  // Level changes take effect at the start of a hand.
  const level = upcomingLevel(t, now)
  if (level !== t.levelIndex) {
    t.levelIndex = level
    t.orbitBigBlinds = []
  }

  const positions = nextPositions(t.players, t.hand)
  if (!positions) return table
  const { sb, bb } = blindsForLevel(t.startBlinds, t.levelIndex)

  t.players.forEach(p => {
    p.bet = 0
    p.committed = 0
    p.ante = 0
    p.hasActed = false
    p.actedAgainst = 0
    if (isAlive(p)) {
      p.status = 'active'
      p.startChips = p.chips
    }
  })

  const sbPlayer = t.players[positions.sbSeat]
  const deadSmallBlind = !isAlive(sbPlayer)
  if (!deadSmallBlind) post(sbPlayer, sb)
  // Blind before ante: a short big blind pays the blind first.
  const bbPlayer = t.players[positions.bbSeat]
  post(bbPlayer, bb)
  const ante = anteFor(t, { sb, bb })
  if (ante > 0) postAnte(bbPlayer, ante)
  if (t.mode === 'orbit') t.orbitBigBlinds.push(t.players[positions.bbSeat].id)

  t.hand = {
    number: (t.hand?.number ?? 0) + 1,
    stage: 'preflop',
    ...positions,
    deadSmallBlind,
    deadButton: !isAlive(t.players[positions.buttonSeat]),
    sb,
    bb,
    ante,
    currentBet: bb, // callers owe the full big blind even if the BB is all-in for less
    lastRaise: bb, // size of the last full raise; the next raise must be at least this
    toAct: null,
    results: null,
    eliminated: [],
  }

  const first = findNextToAct(t, positions.bbSeat)
  if (first === -1) closeRound(t)
  else t.hand.toAct = first
  return t
}

// ─── Betting ─────────────────────────────────────────────────────────────────

function othersInHand(t, i) {
  return t.players.filter((p, j) => j !== i && inHand(p))
}

/**
 * The bet player i has to match. When nobody else can act any more (all the
 * others are all-in), calling more than the largest all-in is pointless, so the
 * target is capped there.
 */
function callTarget(t, i) {
  const others = othersInHand(t, i)
  if (others.some(p => p.status === 'active')) return t.hand.currentBet
  return Math.min(t.hand.currentBet, Math.max(0, ...others.map(p => p.bet)))
}

function needsToAct(t, i) {
  const p = t.players[i]
  if (p.status !== 'active') return false
  const target = callTarget(t, i)
  const anotherCanAct = othersInHand(t, i).some(o => o.status === 'active')
  if (!anotherCanAct) return p.bet < target
  return !p.hasActed || p.bet < target
}

function findNextToAct(t, from) {
  return nextSeat(t.players, from, (_, i) => needsToAct(t, i))
}

/** What the player to act may do. Null when nobody is to act. */
export function legalActions(table) {
  const hand = table.hand
  if (!hand || hand.toAct == null || !STAGES.includes(hand.stage)) return null
  const i = hand.toAct
  const p = table.players[i]
  const toCall = Math.max(0, callTarget(table, i) - p.bet)
  const callAmount = Math.min(toCall, p.chips)
  const maxRaiseTo = p.bet + p.chips
  const anotherCanAct = othersInHand(table, i).some(o => o.status === 'active')
  // A short all-in does not reopen raising for players who already acted,
  // unless the raises since their last action add up to a full raise.
  const raisingOpen = !p.hasActed || hand.currentBet - p.actedAgainst >= hand.lastRaise
  const mayRaise = anotherCanAct && raisingOpen && p.chips > toCall
  const minRaiseTo = Math.min(hand.currentBet + hand.lastRaise, maxRaiseTo)
  return {
    playerIndex: i,
    player: p,
    toCall,
    callAmount,
    canCheck: toCall === 0,
    canCall: toCall > 0,
    isCallAllIn: toCall > 0 && callAmount === p.chips,
    canRaise: mayRaise, // a raise below minRaiseTo is only allowed as an all-in
    isBet: hand.currentBet === 0,
    minRaiseTo,
    maxRaiseTo,
    canAllIn: mayRaise, // all-in for a call amount is offered as "Call (all-in)"
  }
}

/**
 * Apply the action of the player to act.
 * action: { type: 'fold'|'check'|'call'|'raise'|'allin', amount? }
 *   raise.amount is the total the player's bet on this street becomes ("raise to");
 *   with no bet yet on the street, a raise is a bet.
 */
export function act(table, action) {
  const legal = legalActions(table)
  if (!legal) return table
  const t = clone(table)
  const hand = t.hand
  const i = legal.playerIndex
  const p = t.players[i]

  const raiseTo = to => {
    const raiseBy = to - hand.currentBet
    if (raiseBy >= hand.lastRaise) hand.lastRaise = raiseBy
    post(p, to - p.bet)
    hand.currentBet = Math.max(hand.currentBet, to)
  }

  switch (action.type) {
    case 'fold':
      p.status = 'folded'
      break
    case 'check':
      if (!legal.canCheck) return table
      break
    case 'call':
      if (!legal.canCall) return table
      post(p, legal.callAmount)
      break
    case 'raise': {
      const to = Math.floor(Number(action.amount))
      if (!legal.canRaise || !Number.isFinite(to) || to > legal.maxRaiseTo) return table
      if (to < legal.minRaiseTo && to !== legal.maxRaiseTo) return table
      raiseTo(to)
      break
    }
    case 'allin':
      if (legal.canAllIn) raiseTo(legal.maxRaiseTo)
      else if (legal.isCallAllIn) post(p, legal.callAmount)
      else return table
      break
    default:
      return table
  }

  p.hasActed = true
  p.actedAgainst = hand.currentBet

  if (t.players.filter(inHand).length === 1) {
    closeRound(t)
    return t
  }
  const next = findNextToAct(t, i)
  if (next === -1) closeRound(t)
  else hand.toAct = next
  return t
}

/** Give back the part of the biggest bet that nobody matched. */
function returnUncalledBet(t) {
  const bettors = t.players.filter(p => p.bet > 0).sort((a, b) => b.bet - a.bet)
  if (bettors.length === 0) return
  const top = bettors[0]
  const excess = top.bet - (bettors[1]?.bet ?? 0)
  if (excess <= 0) return
  top.bet -= excess
  top.committed -= excess
  top.chips += excess
  if (top.status === 'allin' && top.chips > 0) top.status = 'active'
}

/** The betting round is over: settle it. */
function closeRound(t) {
  const hand = t.hand
  hand.toAct = null
  const live = t.players.filter(inHand)
  if (live.length === 1) {
    winUncontested(t, live[0])
    return
  }
  returnUncalledBet(t)
  if (hand.stage === 'river') hand.stage = 'showdown'
}

/** Can anyone still bet in this hand (at least two players with chips behind)? */
export function bettingPossible(table) {
  return table.players.filter(p => p.status === 'active').length >= 2
}

/** Deal the next street once the betting round is over. */
export function dealNextStreet(table) {
  const hand = table.hand
  if (!hand || hand.toAct != null) return table
  const idx = STAGES.indexOf(hand.stage)
  if (idx === -1 || idx === STAGES.length - 1) return table
  const t = clone(table)
  t.hand.stage = STAGES[idx + 1]
  t.hand.currentBet = 0
  t.hand.lastRaise = t.hand.bb
  t.players.forEach(p => {
    p.bet = 0
    p.hasActed = false
    p.actedAgainst = 0
  })
  // After the flop the first live player left of the button acts first.
  const first = findNextToAct(t, t.hand.buttonSeat)
  if (first === -1) closeRound(t)
  else t.hand.toAct = first
  return t
}

// ─── Showdown and end of hand ────────────────────────────────────────────────

/** Pots of the current hand, main pot first. */
export function handPots(table) {
  return buildPots(table.players)
}

/** Winners in seat order starting left of the button — odd chips go to the first. */
function orderFromButton(t, ids) {
  const n = t.players.length
  const seatDistance = id => {
    const seat = t.players.findIndex(p => p.id === id)
    return (seat - t.hand.buttonSeat - 1 + n) % n
  }
  return [...ids].sort((a, b) => seatDistance(a) - seatDistance(b))
}

function winUncontested(t, winner) {
  const amount = potTotal(t.players)
  winner.chips += amount
  t.hand.results = [{ amount, winners: [{ id: winner.id, amount }], uncontested: true }]
  finishHand(t)
}

/**
 * Award the pots at showdown.
 * selections: one array of winner ids per pot (as returned by handPots); several
 * ids split that pot.
 */
export function awardPots(table, selections) {
  if (!table.hand || table.hand.stage !== 'showdown') return table
  const pots = handPots(table)
  if (!Array.isArray(selections) || selections.length !== pots.length) return table
  const valid = pots.every((pot, k) => {
    const ids = selections[k]
    return Array.isArray(ids) && ids.length > 0 && ids.every(id => pot.eligible.includes(id))
  })
  if (!valid) return table

  const t = clone(table)
  t.hand.results = pots.map((pot, k) => {
    const ids = orderFromButton(t, [...new Set(selections[k])])
    const share = Math.floor(pot.amount / ids.length)
    let oddChips = pot.amount - share * ids.length
    const winners = ids.map(id => {
      const amount = share + (oddChips-- > 0 ? 1 : 0)
      t.players.find(p => p.id === id).chips += amount
      return { id, amount }
    })
    return { amount: pot.amount, winners }
  })
  finishHand(t)
  return t
}

/** Clear the hand, eliminate busted players, and end the tournament if one is left. */
function finishHand(t) {
  const hand = t.hand
  hand.stage = 'done'
  hand.toAct = null
  t.players.forEach(p => {
    p.bet = 0
    p.committed = 0
    p.ante = 0
  })

  const busted = t.players.filter(p => isAlive(p) && p.chips === 0)
  const survivors = t.players.filter(p => isAlive(p) && p.chips > 0)
  // Players busting in the same hand: the one who started it with more chips
  // finishes higher; equal stacks share the place.
  busted.forEach(p => {
    const startedBigger = busted.filter(o => o.startChips > p.startChips).length
    p.place = survivors.length + 1 + startedBigger
  })
  busted.forEach(p => {
    p.status = 'out'
    p.bustedInHand = hand.number
  })
  hand.eliminated = busted.sort((a, b) => a.place - b.place).map(p => p.id)

  if (survivors.length === 1) {
    survivors[0].place = 1
    t.status = 'finished'
    t.winnerId = survivors[0].id
  }
}

// ─── Queries for the UI ──────────────────────────────────────────────────────

export function alivePlayers(table) {
  return table.players.filter(isAlive)
}

/** Final standings: live players by chips, then eliminated players by place. */
export function standings(table) {
  const alive = table.players.filter(isAlive).sort((a, b) => b.chips - a.chips)
  const out = table.players.filter(p => !isAlive(p)).sort((a, b) => a.place - b.place)
  return [...alive, ...out]
}
