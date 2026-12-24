import React from 'react'
import { useGame, useCurrentTable } from '../../store/gameStore.jsx'
import { STAGES, handPots, bettingPossible } from '../../engine/poker.js'
import { potTotal } from '../../engine/pots.js'
import { chips } from '../../utils/format.js'
import PlayerCard from '../PlayerCard/PlayerCard.jsx'
import ActionPanel from '../ActionPanel/ActionPanel.jsx'
import PotDisplay from '../PotDisplay/PotDisplay.jsx'
import WinnerModal from '../WinnerModal/WinnerModal.jsx'
import TournamentWinnerModal from '../TournamentWinnerModal/TournamentWinnerModal.jsx'
import BlindTimer from '../BlindTimer/BlindTimer.jsx'
import './Game.css'

const STAGE_LABELS = {
  preflop: 'Pre-Flop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
}

export default function Game() {
  const { dispatch } = useGame()
  const table = useCurrentTable()
  if (!table || !table.hand) return null

  const { hand } = table
  const stageIdx = STAGES.indexOf(hand.stage) === -1 ? STAGES.length : STAGES.indexOf(hand.stage)
  const pots = handPots(table)
  const bettingStage = STAGES.includes(hand.stage)
  const roundOver = bettingStage && hand.toAct == null
  const nextStage = STAGES[stageIdx + 1]
  const canBet = bettingPossible(table)
  const canUndo = (table.history ?? []).length > 0

  return (
    <div className="game-screen">
      <div className="game-topbar">
        <button className="btn-ghost game-home-btn" onClick={() => dispatch({ type: 'NAVIGATE', payload: 'home' })}>
          ← Home
        </button>
        <div className="game-topbar-center">
          <span className="game-table-name">
            {table.name} · Hand #{hand.number}
          </span>
          <div className="game-stages">
            {STAGES.map((stage, i) => (
              <span
                key={stage}
                className={`game-stage-pip ${
                  i < stageIdx ? 'stage-done' : i === stageIdx ? 'stage-current' : 'stage-future'
                }`}
              >
                {STAGE_LABELS[stage]}
              </span>
            ))}
          </div>
        </div>
        <div className="game-topbar-right">
          <PotDisplay pot={potTotal(table.players)} />
        </div>
      </div>

      <BlindTimer />

      {bettingStage && pots.length > 1 && (
        <div className="game-side-pots-bar">
          {pots.map((pot, i) => (
            <span key={i} className="game-side-pot-chip">
              <span className="game-side-pot-label">{i === 0 ? 'Main pot' : `Side pot ${i}`}</span>
              <span className="game-side-pot-amount">{chips(pot.amount)}</span>
              <span className="game-side-pot-label">{pot.eligible.length} players</span>
            </span>
          ))}
        </div>
      )}

      {hand.stage === 'preflop' && (hand.deadSmallBlind || hand.deadButton) && (
        <div className="game-dead-sb-bar">
          {[hand.deadButton && 'Dead button', hand.deadSmallBlind && 'no small blind this hand']
            .filter(Boolean)
            .join(' · ')}{' '}
          — a player was eliminated last hand
        </div>
      )}

      {bettingStage && hand.currentBet > 0 && (
        <div className="game-current-bet-bar">
          <span className="game-current-bet-label">Current bet:</span>
          <span className="game-current-bet-value">{chips(hand.currentBet)}</span>
        </div>
      )}

      <div className="game-players-grid">
        {table.players.map((player, seat) => (
          <PlayerCard key={player.id} player={player} seat={seat} hand={hand} />
        ))}
      </div>

      {hand.toAct != null && (
        <div className="game-action-section">
          <ActionPanel />
        </div>
      )}

      <div className="game-stage-controls">
        {roundOver && !canBet && (
          <div className="game-allin-notice">No more betting is possible: deal out the board</div>
        )}
        {roundOver && nextStage && (
          <button className="btn-primary game-next-stage-btn" onClick={() => dispatch({ type: 'DEAL_NEXT' })}>
            Deal {STAGE_LABELS[nextStage]} →
          </button>
        )}
        {roundOver && canBet && <div className="game-round-status">Betting round complete</div>}
        <button
          className="btn-ghost game-undo-btn"
          disabled={!canUndo}
          onClick={() => dispatch({ type: 'UNDO' })}
        >
          ↶ Undo
        </button>
      </div>

      {table.status === 'finished' ? <TournamentWinnerModal /> : <WinnerModal />}
    </div>
  )
}
