// Blind structure and level clock. Pure functions, no React.

/** Standard MTT blind ladder [sb, bb]. Levels beyond the end keep doubling. */
export const BLIND_LADDER = [
  [1, 2], [2, 4], [3, 6], [5, 10],
  [10, 20], [15, 30], [25, 50], [50, 100], [75, 150],
  [100, 200], [150, 300], [200, 400], [300, 600], [400, 800],
  [500, 1000], [600, 1200], [800, 1600], [1000, 2000], [1500, 3000],
  [2000, 4000], [3000, 6000], [4000, 8000], [5000, 10000], [6000, 12000],
  [8000, 16000], [10000, 20000], [15000, 30000], [20000, 40000],
  [30000, 60000], [40000, 80000], [50000, 100000],
]

/**
 * Blinds for a level. Level 0 is the table's starting blinds; later levels follow
 * the ladder from the first step with a bigger BB, then double.
 */
export function blindsForLevel(start, levelIndex) {
  if (levelIndex <= 0) return { sb: start.sb, bb: start.bb }
  const ladder = BLIND_LADDER.filter(([, bb]) => bb > start.bb)
  if (levelIndex - 1 < ladder.length) {
    const [sb, bb] = ladder[levelIndex - 1]
    return { sb, bb }
  }
  const [lastSb, lastBb] = ladder.length ? ladder[ladder.length - 1] : [start.sb, start.bb]
  const factor = 2 ** (levelIndex - ladder.length)
  return { sb: lastSb * factor, bb: lastBb * factor }
}

// ─── Level clock (timer mode) ────────────────────────────────────────────────
// clock = { elapsedMs, runningSince }  — runningSince is null while paused.

export function createClock(now) {
  return { elapsedMs: 0, runningSince: now }
}

export function clockElapsed(clock, now) {
  if (!clock) return 0
  return clock.elapsedMs + (clock.runningSince != null ? Math.max(0, now - clock.runningSince) : 0)
}

export function pauseClock(clock, now) {
  if (!clock || clock.runningSince == null) return clock
  return { elapsedMs: clockElapsed(clock, now), runningSince: null }
}

export function resumeClock(clock, now) {
  if (!clock || clock.runningSince != null) return clock
  return { ...clock, runningSince: now }
}

/** Level the clock has reached, and the time left in it. */
export function clockStatus(clock, levelMinutes, now) {
  const duration = Math.max(1, levelMinutes) * 60000
  const elapsed = clockElapsed(clock, now)
  return {
    level: Math.floor(elapsed / duration),
    remainingMs: duration - (elapsed % duration),
    running: !!clock && clock.runningSince != null,
  }
}
