// Main pot and side pots. Pure functions, no React.

/**
 * Build the main pot and side pots from what each player has put in this hand.
 *
 * Each all-in amount of a player still in the hand caps a layer. Every player
 * pays into a layer up to their own contribution (folded players' chips stay in
 * as dead money), and the layer can be won only by players still in the hand
 * who reached it. Neighbouring layers with the same contenders are merged.
 * Antes are dead money and go to the main pot, whoever posted them.
 *
 * @param players [{ id, committed, ante?, status: 'active'|'allin'|'folded'|'out' }]
 * @returns [{ amount, eligible: [ids] }] — main pot first.
 */
export function buildPots(players) {
  const pots = layeredPots(players)
  const antes = players.reduce((sum, p) => sum + (p.ante || 0), 0)
  if (antes > 0) {
    if (pots.length) pots[0].amount += antes
    else pots.push({ amount: antes, eligible: players.filter(isLive).map(p => p.id) })
  }
  return pots
}

const isLive = p => p.status === 'active' || p.status === 'allin'

function layeredPots(players) {
  const contributors = players.filter(p => p.committed > 0)
  if (contributors.length === 0) return []

  const live = contributors.filter(isLive)
  const caps = [...new Set(live.filter(p => p.status === 'allin').map(p => p.committed))]
    .sort((a, b) => a - b)
  const top = Math.max(...contributors.map(p => p.committed))
  if (caps.length === 0 || caps[caps.length - 1] < top) caps.push(top)

  const pots = []
  let carry = 0 // dead money from a layer nobody live reached
  let prev = 0
  for (const cap of caps) {
    let amount = carry
    for (const p of contributors) amount += Math.min(p.committed, cap) - Math.min(p.committed, prev)
    const eligible = live.filter(p => p.committed > prev).map(p => p.id)
    if (eligible.length === 0) {
      if (pots.length) pots[pots.length - 1].amount += amount
      else carry = amount
    } else if (amount > 0) {
      const last = pots[pots.length - 1]
      if (last && sameSet(last.eligible, eligible)) last.amount += amount
      else pots.push({ amount, eligible })
      carry = 0
    }
    prev = cap
  }
  return pots
}

function sameSet(a, b) {
  return a.length === b.length && a.every(id => b.includes(id))
}

export function potTotal(players) {
  return players.reduce((sum, p) => sum + (p.committed || 0) + (p.ante || 0), 0)
}
