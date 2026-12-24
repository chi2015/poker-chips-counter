import React from 'react'
import { useGame, useCurrentTable, useNow } from '../../store/gameStore.jsx'
import { currentBlinds, upcomingLevel, handsLeftInOrbit, anteFor } from '../../engine/poker.js'
import { blindsForLevel, clockStatus } from '../../engine/blinds.js'
import { chips, clockText } from '../../utils/format.js'
import './BlindTimer.css'

/** Level bar: current blinds, progress to the next level, and what comes next. */
export default function BlindTimer() {
  const { dispatch } = useGame()
  const table = useCurrentTable()
  const isTimer = table?.mode === 'timer'
  const running = isTimer && table.status === 'playing' && table.clock?.runningSince != null
  const now = useNow(running)

  if (!table || table.status !== 'playing') return null

  const blinds = currentBlinds(table)
  const nextLevel = upcomingLevel(table, now)
  const levelUpPending = nextLevel > table.levelIndex
  const following = blindsForLevel(table.startBlinds, levelUpPending ? nextLevel : table.levelIndex + 1)
  const blindText = b => {
    const ante = b.ante ?? anteFor(table, b)
    return `${chips(b.sb)}/${chips(b.bb)}${ante > 0 ? ` · ante ${chips(ante)}` : ''}`
  }

  let progress
  let warning = false
  if (isTimer) {
    const status = clockStatus(table.clock, table.levelMinutes, now)
    warning = !levelUpPending && status.remainingMs < 60000
    progress = levelUpPending ? 'time is up' : clockText(status.remainingMs)
  } else {
    const left = handsLeftInOrbit(table)
    progress = levelUpPending ? 'orbit complete' : `${left} hand${left === 1 ? '' : 's'} left in orbit`
  }

  function toggleClock() {
    dispatch({ type: 'SET_CLOCK_RUNNING', payload: { running: !running, now: Date.now() } })
  }

  const className = [
    'blind-timer-bar',
    warning && 'blind-timer-bar--warning',
    levelUpPending && 'blind-timer-bar--pending',
    isTimer && !running && 'blind-timer-bar--paused',
  ].filter(Boolean).join(' ')

  return (
    <div className={className}>
      <span>
        Level {table.levelIndex + 1} · <strong>{blindText(blinds)}</strong> · {progress}
        {isTimer && !running && ' · paused'}
      </span>
      <span className="blind-timer-next">
        {levelUpPending ? 'Next hand' : 'Next'}: {blindText(following)}
      </span>
      {isTimer && (
        <button className="btn-ghost blind-timer-toggle" onClick={toggleClock}>
          {running ? '❚❚ Pause' : '▶ Resume'}
        </button>
      )}
    </div>
  )
}
