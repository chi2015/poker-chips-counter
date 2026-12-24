import React, { useState, useEffect } from 'react'
import { useGame, useCurrentTable, useNow } from '../../store/gameStore.jsx'
import { handPots, upcomingLevel, anteFor } from '../../engine/poker.js'
import { blindsForLevel } from '../../engine/blinds.js'
import { chips, ordinal } from '../../utils/format.js'
import './WinnerModal.css'

const potLabel = (pots, i) => (pots.length === 1 ? 'Pot' : i === 0 ? 'Main pot' : `Side pot ${i}`)

export default function WinnerModal() {
  const table = useCurrentTable()
  const stage = table?.hand?.stage
  if (stage === 'showdown') return <Showdown table={table} />
  if (stage === 'done') return <HandResults table={table} />
  return null
}

function Showdown({ table }) {
  const { dispatch } = useGame()
  const pots = handPots(table)
  const [picked, setPicked] = useState({}) // { [potIndex]: ids[] }

  useEffect(() => setPicked({}), [table.hand.number])

  // A pot only one player can win needs no choice.
  const selectionFor = i => picked[i] ?? (pots[i].eligible.length === 1 ? pots[i].eligible : [])
  const selections = pots.map((_, i) => selectionFor(i))
  const ready = selections.every(ids => ids.length > 0)
  const name = id => table.players.find(p => p.id === id)?.name ?? '?'

  function toggle(potIndex, id) {
    const current = selectionFor(potIndex)
    const next = current.includes(id) ? current.filter(x => x !== id) : [...current, id]
    setPicked(prev => ({ ...prev, [potIndex]: next }))
  }

  return (
    <div className="winner-modal-overlay">
      <div className="winner-modal">
        <div className="winner-modal-header">
          <span className="winner-modal-icon">🃏</span>
          <h2 className="winner-modal-title">Showdown</h2>
        </div>
        <p className="winner-split-hint">
          Choose the winner of each pot. Choose several players to split a pot.
        </p>

        <div className="winner-pots-section">
          {pots.map((pot, i) => {
            const selected = selectionFor(i)
            const share = selected.length ? Math.floor(pot.amount / selected.length) : 0
            return (
              <div key={i} className="winner-pot-item">
                <div className="winner-pot-header">
                  <span className="winner-pot-label">{potLabel(pots, i)}</span>
                  <span className="winner-pot-amount">{chips(pot.amount)}</span>
                </div>
                <div className="winner-split-players">
                  {pot.eligible.map(id => {
                    const isSelected = selected.includes(id)
                    return (
                      <button
                        key={id}
                        className={`winner-split-player${isSelected ? ' winner-split-player--selected' : ''}`}
                        onClick={() => toggle(i, id)}
                      >
                        <span className="winner-split-check">{isSelected ? '✓' : ''}</span>
                        <span className="winner-split-name">{name(id)}</span>
                        {isSelected && (
                          <span className="winner-split-share">
                            +{chips(selected.length > 1 ? share : pot.amount)}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
                {selected.length > 1 && (
                  <p className="winner-split-hint">
                    {selected.length}-way split
                    {pot.amount % selected.length > 0 && ' · odd chips go to the first winner left of the button'}
                  </p>
                )}
              </div>
            )
          })}
        </div>

        <div className="winner-modal-footer">
          <button
            className="btn-primary winner-new-hand-btn"
            disabled={!ready}
            onClick={() => dispatch({ type: 'AWARD_POTS', payload: { selections } })}
          >
            Award {pots.length > 1 ? 'pots' : 'pot'}
          </button>
          <button className="btn-ghost winner-undo-btn" onClick={() => dispatch({ type: 'UNDO' })}>
            ↶ Undo last action
          </button>
        </div>
      </div>
    </div>
  )
}

function HandResults({ table }) {
  const { dispatch } = useGame()
  const { hand } = table
  const results = hand.results ?? []
  const player = id => table.players.find(p => p.id === id)
  const now = useNow(table.mode === 'timer')
  const nextLevel = upcomingLevel(table, now)
  const nextBlinds = blindsForLevel(table.startBlinds, nextLevel)
  const nextAnte = anteFor(table, nextBlinds)
  const uncontested = results.length === 1 && results[0].uncontested
  const title = uncontested ? `${player(results[0].winners[0].id)?.name} wins` : 'Hand complete'

  return (
    <div className="winner-modal-overlay">
      <div className="winner-modal">
        <div className="winner-modal-header">
          <span className="winner-modal-icon">🏆</span>
          <h2 className="winner-modal-title">{title}</h2>
        </div>

        <div className="winner-pots-section">
          {results.map((r, i) => (
            <div key={i} className="winner-pot-item">
              <div className="winner-pot-header">
                <span className="winner-pot-label">
                  {uncontested ? 'Everyone else folded' : potLabel(results, i)}
                </span>
                <span className="winner-pot-amount">{chips(r.amount)}</span>
              </div>
              {r.winners.map(w => (
                <div key={w.id} className="winner-result-row">
                  <span>{player(w.id)?.name}</span>
                  <span className="winner-player-win-amount">+{chips(w.amount)}</span>
                </div>
              ))}
            </div>
          ))}
        </div>

        {hand.eliminated.length > 0 && (
          <div className="winner-eliminated">
            {hand.eliminated.map(id => (
              <div key={id}>
                {player(id)?.name} is eliminated in {ordinal(player(id)?.place)} place
              </div>
            ))}
          </div>
        )}

        {nextLevel > table.levelIndex && (
          <div className="winner-blinds-up">
            Blinds go up next hand: level {nextLevel + 1} · {chips(nextBlinds.sb)}/{chips(nextBlinds.bb)}
            {nextAnte > 0 && ` · ante ${chips(nextAnte)}`}
          </div>
        )}

        <div className="winner-modal-footer">
          <button
            className="btn-primary winner-new-hand-btn"
            onClick={() => dispatch({ type: 'NEXT_HAND', payload: { now: Date.now() } })}
          >
            Next hand
          </button>
          <button className="btn-ghost winner-undo-btn" onClick={() => dispatch({ type: 'UNDO' })}>
            ↶ Undo
          </button>
        </div>
      </div>
    </div>
  )
}
