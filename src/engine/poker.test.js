// Engine tests. Run with: npm test  (plain Node, no dependencies)

import {
  createTable, addPlayer, startTournament, startHand, act, legalActions,
  dealNextStreet, awardPots, handPots, nextPositions, upcomingLevel,
  setClockRunning, bettingPossible,
} from './poker.js'
import { buildPots } from './pots.js'
import { blindsForLevel } from './blinds.js'

let passed = 0
let failed = 0

function test(name, fn) {
  try {
    fn()
    passed++
    console.log(`  ✓ ${name}`)
  } catch (e) {
    failed++
    console.error(`  ✗ ${name}\n    ${e.stack.split('\n').slice(0, 3).join('\n    ')}`)
  }
}

function eq(actual, expected, what = '') {
  const a = JSON.stringify(actual)
  const b = JSON.stringify(expected)
  if (a !== b) throw new Error(`${what} expected ${b}, got ${a}`)
}

const MIN = 60000

/** Table with players named by `stacks` keys order: { A: 1000, B: 1000, ... }. */
function makeTable(stacks, opts = {}) {
  let t = createTable({
    name: 'T', buyIn: 1000, smallBlind: opts.smallBlind ?? 10, bigBlind: opts.bigBlind ?? 20,
    mode: opts.mode ?? 'orbit', levelMinutes: opts.levelMinutes ?? 0, ante: opts.ante,
  })
  for (const [name, chips] of Object.entries(stacks)) t = addPlayer(t, name, chips)
  return startTournament(t, 0)
}

const P = (t, name) => t.players.find(p => p.name === name)
const toActName = t => (t.hand.toAct == null ? null : t.players[t.hand.toAct].name)
const total = t => t.players.reduce((s, p) => s + p.chips + p.committed + p.ante, 0)

function play(t, ...actions) {
  for (const a of actions) {
    const [type, amount] = a.split(' ')
    const next = act(t, { type, amount: amount && Number(amount) })
    if (next === t) throw new Error(`action "${a}" by ${toActName(t)} was rejected`)
    t = next
  }
  return t
}

console.log('\nBlinds and positions')

test('4 players: button seat 0, SB 1, BB 2, UTG acts first', () => {
  const t = makeTable({ A: 1000, B: 1000, C: 1000, D: 1000 })
  eq([t.hand.buttonSeat, t.hand.sbSeat, t.hand.bbSeat], [0, 1, 2])
  eq([P(t, 'B').bet, P(t, 'C').bet], [10, 20])
  eq(toActName(t), 'D')
})

test('heads-up: button posts SB and acts first preflop, BB acts first after the flop', () => {
  let t = makeTable({ A: 1000, B: 1000 })
  eq([t.hand.buttonSeat, t.hand.sbSeat, t.hand.bbSeat], [0, 0, 1])
  eq(toActName(t), 'A')
  t = play(t, 'call', 'check')
  t = dealNextStreet(t)
  eq(toActName(t), 'B')
})

test('button, SB and BB move one seat each hand', () => {
  let t = makeTable({ A: 1000, B: 1000, C: 1000, D: 1000 })
  t = play(t, 'fold', 'fold', 'fold')
  t = startHand(t, 0)
  eq([t.hand.buttonSeat, t.hand.sbSeat, t.hand.bbSeat], [1, 2, 3])
})

test('dead small blind when the big blind busted', () => {
  // Seats 0..3: D=0, SB=1, BB=2. Seat 2 is out before the next hand.
  const players = ['A', 'B', 'C', 'D'].map(n => ({ name: n, status: n === 'C' ? 'out' : 'active' }))
  const pos = nextPositions(players, { buttonSeat: 0, sbSeat: 1, bbSeat: 2 })
  eq(pos, { buttonSeat: 1, sbSeat: 2, bbSeat: 3 }) // SB seat 2 is empty → dead SB
})

test('dead button when the small blind busted, and the last BB pays the SB', () => {
  const players = ['A', 'B', 'C', 'D'].map(n => ({ name: n, status: n === 'B' ? 'out' : 'active' }))
  const pos = nextPositions(players, { buttonSeat: 0, sbSeat: 1, bbSeat: 2 })
  eq(pos, { buttonSeat: 1, sbSeat: 2, bbSeat: 3 }) // button on empty seat 1
})

test('BB skips empty seats; SB still goes to the previous BB', () => {
  // 6 seats, seat 4 empty. D=1, SB=2, BB=3 → BB moves past seat 4 to seat 5.
  const players = ['A', 'B', 'C', 'D', 'E', 'F'].map(n => ({ status: n === 'E' ? 'out' : 'active' }))
  const pos = nextPositions(players, { buttonSeat: 1, sbSeat: 2, bbSeat: 3 })
  eq(pos, { buttonSeat: 2, sbSeat: 3, bbSeat: 5 })
})

test('going heads-up: the player who just paid BB does not pay it again', () => {
  const players = [{ status: 'active' }, { status: 'out' }, { status: 'active' }]
  const pos = nextPositions(players, { buttonSeat: 0, sbSeat: 1, bbSeat: 2 })
  eq(pos, { buttonSeat: 2, sbSeat: 2, bbSeat: 0 })
})

test('a hand with a dead small blind posts only the big blind', () => {
  let t = makeTable({ A: 1000, B: 1000, C: 20, D: 1000 }) // C is BB, all-in from the blind
  t = play(t, 'call', 'fold', 'fold') // D calls, A, B fold; C all-in → closes
  t = dealNextStreet(dealNextStreet(dealNextStreet(t)))
  eq(t.hand.stage, 'showdown')
  t = awardPots(t, [[P(t, 'D').id]])
  eq(P(t, 'C').status, 'out')
  t = startHand(t, 0)
  eq([t.hand.buttonSeat, t.hand.sbSeat, t.hand.bbSeat], [1, 2, 3])
  eq(t.hand.deadSmallBlind, true)
  eq(P(t, 'D').bet, 20)
  eq(t.players.reduce((s, p) => s + p.committed, 0), 20)
})

console.log('\nBetting')

test('everyone folds to the BB: BB wins the blinds', () => {
  let t = makeTable({ A: 1000, B: 1000, C: 1000 })
  t = play(t, 'fold', 'fold')
  eq(t.hand.stage, 'done')
  eq(P(t, 'C').chips, 1010)
  eq(P(t, 'B').chips, 990)
})

test('limped pot: the big blind gets the option', () => {
  let t = makeTable({ A: 1000, B: 1000, C: 1000 })
  t = play(t, 'call', 'call')
  eq(toActName(t), 'C')
  eq(legalActions(t).canCheck, true)
  eq(legalActions(t).canRaise, true)
  t = play(t, 'check')
  eq(t.hand.toAct, null)
})

test('minimum raise is the size of the last raise', () => {
  let t = makeTable({ A: 1000, B: 1000, C: 1000 })
  eq(legalActions(t).minRaiseTo, 40)
  eq(act(t, { type: 'raise', amount: 30 }), t) // too small
  t = play(t, 'raise 70') // raise by 50
  eq(legalActions(t).minRaiseTo, 120)
})

test('postflop minimum bet is the big blind', () => {
  let t = makeTable({ A: 1000, B: 1000, C: 1000 })
  t = dealNextStreet(play(t, 'call', 'call', 'check'))
  eq(toActName(t), 'B')
  eq(legalActions(t).isBet, true)
  eq(legalActions(t).minRaiseTo, 20)
})

test('a short all-in raise does not reopen raising for players who already acted', () => {
  let t = makeTable({ A: 1000, B: 1000, C: 1000, D: 130 })
  t = dealNextStreet(play(t, 'call', 'call', 'call', 'check')) // flop, B first
  t = play(t, 'raise 100', 'call', 'call') // B bets 100, C calls, D calls
  // pot is now 80 + 300; A still to act
  eq(toActName(t), 'A')
  t = play(t, 'fold')
  // nobody left to act: round closed
  eq(t.hand.toAct, null)
})

test('short all-in: earlier actors may only call or fold', () => {
  let t = makeTable({ A: 1000, B: 1000, C: 1000, D: 150 })
  t = dealNextStreet(play(t, 'call', 'call', 'call', 'check'))
  t = play(t, 'raise 100', 'call') // B bets 100, C calls
  t = play(t, 'allin') // D all-in for 130 total (raise of 30 < 100)
  eq(P(t, 'D').bet, 130)
  t = play(t, 'fold') // A folds
  eq(toActName(t), 'B')
  eq(legalActions(t).canRaise, false)
  eq(legalActions(t).toCall, 30)
})

test('several short all-ins adding up to a full raise do reopen raising', () => {
  let t = makeTable({ A: 2000, B: 2000, C: 170, D: 240 })
  t = dealNextStreet(play(t, 'call', 'call', 'call', 'check')) // flop: B, C, D, A
  t = play(t, 'raise 100') // B bets 100
  t = play(t, 'allin') // C all-in 150 (+50, short)
  t = play(t, 'allin') // D all-in 220 (+70, short) — 120 since B acted ≥ 100
  t = play(t, 'call') // A calls 220
  eq(toActName(t), 'B')
  eq(legalActions(t).canRaise, true)
})

test('heads-up, BB all-in for less than a full BB: SB only has to call that amount', () => {
  let t = makeTable({ A: 1000, B: 15 })
  eq(P(t, 'B').status, 'allin')
  eq(legalActions(t).toCall, 5)
  eq(legalActions(t).canRaise, false)
  t = play(t, 'call')
  eq(t.hand.toAct, null)
  eq(P(t, 'A').committed, 15)
})

test('uncalled part of a bet goes back to the bettor', () => {
  let t = makeTable({ A: 1000, B: 1000, C: 300 })
  t = play(t, 'allin', 'fold', 'call') // A all-in 1000, B folds, C calls all-in 300
  eq(P(t, 'A').chips, 700)
  eq(P(t, 'A').committed, 300)
  eq(t.hand.toAct, null)
  eq(bettingPossible(t), false)
})

console.log('\nPots')

test('main pot and side pots from three different all-ins', () => {
  const pots = buildPots([
    { id: 'a', committed: 100, status: 'allin' },
    { id: 'b', committed: 300, status: 'allin' },
    { id: 'c', committed: 300, status: 'active' },
    { id: 'd', committed: 50, status: 'folded' },
  ])
  eq(pots, [
    { amount: 350, eligible: ['a', 'b', 'c'] },
    { amount: 400, eligible: ['b', 'c'] },
  ])
})

test('folded chips stay in the pot but give no claim to it', () => {
  const pots = buildPots([
    { id: 'a', committed: 200, status: 'folded' },
    { id: 'b', committed: 500, status: 'active' },
    { id: 'c', committed: 500, status: 'active' },
  ])
  eq(pots, [{ amount: 1200, eligible: ['b', 'c'] }])
})

test('full hand with side pots: each pot goes to its own winner', () => {
  let t = makeTable({ A: 1000, B: 300, C: 100, D: 1000 })
  // D (UTG) raises to 1000 all-in, A calls, B all-in 300, C all-in 100
  t = play(t, 'allin', 'call', 'allin', 'allin')
  eq(t.hand.toAct, null)
  t = dealNextStreet(dealNextStreet(dealNextStreet(t)))
  eq(t.hand.stage, 'showdown')
  const pots = handPots(t)
  eq(pots.map(p => p.amount), [400, 600, 1400])
  // C wins main, B wins side 1, A wins side 2
  t = awardPots(t, [[P(t, 'C').id], [P(t, 'B').id], [P(t, 'A').id]])
  eq([P(t, 'A').chips, P(t, 'B').chips, P(t, 'C').chips, P(t, 'D').chips], [1400, 600, 400, 0])
  eq(P(t, 'D').status, 'out')
})

test('split pot: the odd chip goes to the first winner left of the button', () => {
  // Blinds 5/10. A (button) raises to 333, B folds the SB, C calls all-in → 671.
  let t = makeTable({ A: 1000, B: 1000, C: 333 }, { smallBlind: 5, bigBlind: 10 })
  t = play(t, 'raise 333', 'fold', 'call')
  t = dealNextStreet(dealNextStreet(dealNextStreet(t)))
  eq(handPots(t), [{ amount: 671, eligible: [P(t, 'A').id, P(t, 'C').id] }])
  t = awardPots(t, [[P(t, 'A').id, P(t, 'C').id]])
  eq(P(t, 'C').chips, 336) // seat 2 comes before the button seat 0
  eq(P(t, 'A').chips, 1000 - 333 + 335)
})

console.log('\nBig blind ante')

test('without ante nobody posts one', () => {
  const t = makeTable({ A: 1000, B: 1000, C: 1000 })
  eq(t.hand.ante, 0)
  eq(t.players.map(p => p.ante), [0, 0, 0])
})

test('the big blind posts an ante of one big blind; it is not part of the bet', () => {
  const t = makeTable({ A: 1000, B: 1000, C: 1000 }, { ante: 'bb' })
  eq([P(t, 'C').bet, P(t, 'C').ante, P(t, 'C').chips], [20, 20, 960])
  eq(t.hand.currentBet, 20)
  eq(legalActions(t).toCall, 20) // A calls just the big blind
  eq(handPots(t), [{ amount: 50, eligible: [P(t, 'B').id, P(t, 'C').id] }]) // A has not acted yet
})

test('everyone folds to the big blind: BB wins blinds and own ante back', () => {
  let t = makeTable({ A: 1000, B: 1000, C: 1000 }, { ante: 'bb' })
  t = play(t, 'fold', 'fold')
  eq(P(t, 'C').chips, 1010)
})

test('short big blind: the blind is paid before the ante', () => {
  const t = makeTable({ A: 1000, B: 1000, C: 30 }, { ante: 'bb' })
  eq([P(t, 'C').bet, P(t, 'C').ante, P(t, 'C').status], [20, 10, 'allin'])
})

test('the ante goes to the main pot, not to a side pot', () => {
  let t = makeTable({ A: 1000, B: 1000, C: 100 }, { ante: 'bb' })
  // C (BB) posts 20 + ante 20 = 60 behind; A raises to 300, B calls, C calls all-in 80
  t = play(t, 'raise 300', 'call', 'call')
  eq(P(t, 'C').committed, 80)
  t = dealNextStreet(t)
  t = play(t, 'check', 'check')
  t = dealNextStreet(dealNextStreet(play(dealNextStreet(t), 'check', 'check')))
  t = play(t, 'check', 'check')
  eq(handPots(t).map(p => p.amount), [80 * 3 + 20, 220 * 2])
  t = awardPots(t, [[P(t, 'C').id], [P(t, 'A').id]])
  eq(P(t, 'C').chips, 260)
})

test('ante follows the level: it grows with the big blind', () => {
  let t = makeTable({ A: 1000, B: 1000 }, { ante: 'bb', mode: 'timer', levelMinutes: 10 })
  t = startHand(play(t, 'fold'), 10 * MIN)
  eq([t.hand.bb, t.hand.ante, P(t, 'A').ante], [30, 30, 30]) // A is BB in hand 2
})

console.log('\nEliminations and finish')

test('two players busting in one hand: bigger starting stack places higher', () => {
  let t = makeTable({ A: 2000, B: 300, C: 500 })
  t = play(t, 'allin', 'allin', 'allin') // A, B, C all-in
  t = dealNextStreet(dealNextStreet(dealNextStreet(t)))
  t = awardPots(t, handPots(t).map(() => [P(t, 'A').id]))
  eq(t.status, 'finished')
  eq([P(t, 'A').place, P(t, 'C').place, P(t, 'B').place], [1, 2, 3])
  eq(t.hand.eliminated, [P(t, 'C').id, P(t, 'B').id])
})

console.log('\nLevels')

test('orbit mode: blinds go up once every live player has paid the BB', () => {
  let t = makeTable({ A: 1000, B: 1000, C: 1000 })
  const foldAround = x => {
    while (x.hand.stage !== 'done') x = act(x, { type: 'fold' })
    return x
  }
  for (let h = 1; h <= 3; h++) {
    eq(t.levelIndex, 0, `hand ${h}`)
    t = startHand(foldAround(t), 0)
  }
  eq(t.levelIndex, 1)
  eq([t.hand.sb, t.hand.bb], [15, 30])
})

test('timer mode: new level starts with the first hand after the time runs out', () => {
  let t = makeTable({ A: 1000, B: 1000 }, { mode: 'timer', levelMinutes: 10 })
  t = play(t, 'fold')
  eq(upcomingLevel(t, 9 * MIN), 0)
  eq(upcomingLevel(t, 10 * MIN), 1)
  t = startHand(t, 25 * MIN)
  eq(t.levelIndex, 2)
  eq([t.hand.sb, t.hand.bb], [25, 50])
})

test('timer mode: a paused clock does not advance', () => {
  let t = makeTable({ A: 1000, B: 1000 }, { mode: 'timer', levelMinutes: 10 })
  t = setClockRunning(t, false, 5 * MIN)
  eq(upcomingLevel(t, 60 * MIN), 0)
  t = setClockRunning(t, true, 60 * MIN)
  eq(upcomingLevel(t, 65 * MIN), 1)
})

test('blind ladder continues from custom starting blinds and keeps doubling', () => {
  eq(blindsForLevel({ sb: 10, bb: 20 }, 1), { sb: 15, bb: 30 })
  eq(blindsForLevel({ sb: 50, bb: 100 }, 1), { sb: 75, bb: 150 })
  eq(blindsForLevel({ sb: 50000, bb: 100000 }, 1), { sb: 100000, bb: 200000 })
  eq(blindsForLevel({ sb: 10, bb: 20 }, 26), { sb: 50000, bb: 100000 })
  eq(blindsForLevel({ sb: 10, bb: 20 }, 27), { sb: 100000, bb: 200000 })
})

console.log('\nRandom play (chip conservation and invariants)')

test('1000 random tournaments keep every chip and always finish', () => {
  let seed = 12345
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
  for (let game = 0; game < 1000; game++) {
    const n = 2 + Math.floor(rand() * 7)
    const stacks = {}
    for (let i = 0; i < n; i++) stacks['P' + i] = 50 + Math.floor(rand() * 1500)
    let t = makeTable(stacks, { ante: rand() < 0.5 ? 'bb' : 'none' })
    const chips = total(t)
    let steps = 0
    while (t.status === 'playing') {
      if (++steps > 20000) throw new Error(`game ${game} did not finish`)
      const h = t.hand
      if (h.stage === 'done') {
        t = startHand(t, 0)
      } else if (h.stage === 'showdown') {
        const sel = handPots(t).map(pot => {
          const k = 1 + Math.floor(rand() * Math.min(2, pot.eligible.length))
          return pot.eligible.slice(0, k)
        })
        t = awardPots(t, sel)
      } else if (h.toAct == null) {
        t = dealNextStreet(t)
      } else {
        const l = legalActions(t)
        const options = ['fold']
        if (l.canCheck) options.push('check', 'check')
        if (l.canCall) options.push('call', 'call')
        if (l.canRaise) options.push('raise', 'allin')
        const type = options[Math.floor(rand() * options.length)]
        const amount = l.minRaiseTo + Math.floor(rand() * (l.maxRaiseTo - l.minRaiseTo + 1))
        const next = act(t, { type, amount })
        if (next === t) throw new Error(`legal action ${type} rejected`)
        t = next
      }
      if (total(t) !== chips) throw new Error(`game ${game}: chips ${total(t)} ≠ ${chips}`)
      if (t.players.some(p => p.chips < 0)) throw new Error('negative stack')
    }
    const winners = t.players.filter(p => p.status !== 'out')
    eq(winners.length, 1)
    eq(winners[0].chips, chips)
    eq(t.players.map(p => p.place).sort((a, b) => a - b)[0], 1)
  }
})

console.log(`\n${passed} passed, ${failed} failed\n`)
if (failed > 0) process.exit(1)
