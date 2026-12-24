import React from 'react'
import { chips, ordinal } from '../../utils/format.js'
import './PlayerCard.css'

const STATUS_CLASS = {
  active: 'status-active',
  folded: 'status-folded',
  allin: 'status-allin',
  out: 'status-folded',
}

export default function PlayerCard({ player, seat, hand }) {
  const isOut = player.status === 'out'
  const isToAct = hand.toAct === seat
  const isButton = hand.buttonSeat === seat
  const isSmallBlind = hand.sbSeat === seat && !hand.deadSmallBlind
  const isBigBlind = hand.bbSeat === seat

  const statusText = isOut
    ? player.place ? `OUT · ${ordinal(player.place)}` : 'OUT'
    : isToAct ? 'TO ACT'
    : player.status === 'allin' ? 'ALL IN'
    : player.status.toUpperCase()

  const cardClass = [
    'player-card',
    isToAct && 'player-card--active',
    player.status === 'folded' && 'player-card--folded',
    player.status === 'allin' && 'player-card--allin',
    isOut && 'player-card--out',
  ].filter(Boolean).join(' ')

  return (
    <div className={cardClass}>
      {isToAct && <div className="player-card-active-pulse" />}

      <div className="player-card-header">
        <div className="player-card-name-row">
          {isButton && (
            <span className="dealer-chip" title={isOut ? 'Dead button' : 'Dealer'}>D</span>
          )}
          {isSmallBlind && <span className="dealer-chip sb-chip" title="Small blind">SB</span>}
          {isBigBlind && <span className="dealer-chip bb-chip" title="Big blind">BB</span>}
          <span className="player-card-name">{player.name}</span>
        </div>
        <span className={`player-status-badge ${STATUS_CLASS[player.status] ?? ''}`}>{statusText}</span>
      </div>

      {!isOut && (
        <div className="player-card-chips">
          <span className="player-card-chips-label">Chips</span>
          <span className="player-card-chips-value">{chips(player.chips)}</span>
        </div>
      )}

      {player.bet > 0 && (
        <div className="player-card-bet">
          <span className="player-card-bet-label">Bet</span>
          <span className="player-card-bet-value">{chips(player.bet)}</span>
        </div>
      )}

      {player.ante > 0 && (
        <div className="player-card-bet">
          <span className="player-card-bet-label">Ante</span>
          <span className="player-card-bet-value">{chips(player.ante)}</span>
        </div>
      )}

      {player.status === 'folded' && <div className="player-card-fold-overlay">FOLDED</div>}
    </div>
  )
}
