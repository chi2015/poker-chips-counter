import React from 'react'
import { useGame, useCurrentTable } from '../../store/gameStore.jsx'
import { standings } from '../../engine/poker.js'
import { chips, ordinal } from '../../utils/format.js'
import './TournamentWinnerModal.css'

export default function TournamentWinnerModal() {
  const { dispatch } = useGame()
  const table = useCurrentTable()
  if (!table || table.status !== 'finished') return null

  const winner = table.players.find(p => p.id === table.winnerId)
  if (!winner) return null

  return (
    <div className="tourn-overlay">
      <div className="tourn-modal">
        <div className="tourn-trophy">🏆</div>
        <h2 className="tourn-title">Tournament Winner!</h2>
        <p className="tourn-name">{winner.name}</p>
        <p className="tourn-chips">{chips(winner.chips)} chips</p>

        <ol className="tourn-standings">
          {standings(table).map(p => (
            <li key={p.id}>
              <span>{ordinal(p.place)}</span>
              <span>{p.name}</span>
              {p.bustedInHand && <span className="tourn-standings-hand">hand #{p.bustedInHand}</span>}
            </li>
          ))}
        </ol>

        <button className="btn-primary tourn-close-btn" onClick={() => dispatch({ type: 'NAVIGATE', payload: 'home' })}>
          Back to tables
        </button>
        <button className="btn-ghost tourn-undo-btn" onClick={() => dispatch({ type: 'UNDO' })}>
          ↶ Undo last hand result
        </button>
      </div>
    </div>
  )
}
