import React, { useState, useEffect } from 'react'
import { useGame, useCurrentTable } from '../../store/gameStore.jsx'
import { legalActions } from '../../engine/poker.js'
import { potTotal } from '../../engine/pots.js'
import { chips } from '../../utils/format.js'
import './ActionPanel.css'

export default function ActionPanel() {
  const { dispatch } = useGame()
  const table = useCurrentTable()
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')

  const legal = table ? legalActions(table) : null
  const turnKey = table ? `${table.hand?.number}-${table.hand?.stage}-${table.hand?.toAct}-${table.hand?.currentBet}` : ''

  useEffect(() => {
    setAmount('')
    setError('')
  }, [turnKey])

  if (!legal) return null

  const { player, toCall, callAmount, minRaiseTo, maxRaiseTo } = legal
  const hand = table.hand
  // A full raise is possible only if the stack covers the minimum; otherwise just all-in.
  const canSizeRaise = legal.canRaise && maxRaiseTo > minRaiseTo
  const raiseWord = legal.isBet ? 'Bet' : 'Raise to'

  function send(type, value) {
    dispatch({ type: 'PLAYER_ACTION', payload: { type, amount: value } })
  }

  function submitRaise() {
    const to = Math.floor(Number(amount))
    if (!amount || !Number.isFinite(to)) return setError('Enter an amount')
    if (to > maxRaiseTo) return setError(`Max ${chips(maxRaiseTo)} (all-in)`)
    if (to < minRaiseTo) return setError(`Minimum ${legal.isBet ? 'bet' : 'raise to'} ${chips(minRaiseTo)}`)
    send(to === maxRaiseTo ? 'allin' : 'raise', to)
  }

  // Quick sizes, as the total bet after the raise.
  const pot = potTotal(table.players)
  const target = player.bet + toCall
  const potFraction = f => target + Math.round(f * (pot + toCall))
  const presets = (hand.stage === 'preflop'
    ? [
        { label: 'Min', value: minRaiseTo },
        { label: '2.5×', value: Math.round(hand.currentBet * 2.5) },
        { label: '3×', value: hand.currentBet * 3 },
        { label: 'Pot', value: potFraction(1) },
      ]
    : [
        { label: 'Min', value: minRaiseTo },
        { label: '½ Pot', value: potFraction(0.5) },
        { label: '¾ Pot', value: potFraction(0.75) },
        { label: 'Pot', value: potFraction(1) },
      ]
  ).filter((p, i, all) => p.value >= minRaiseTo && p.value < maxRaiseTo && all.findIndex(o => o.value === p.value) === i)

  return (
    <div className="action-panel">
      <div className="action-panel-player-info">
        <span className="action-panel-name">{player.name}</span>
        <span className="action-panel-chips chip-badge">{chips(player.chips)}</span>
        {toCall > 0 && <span className="action-panel-to-call">To call: {chips(callAmount)}</span>}
      </div>

      {canSizeRaise && (
        <div className="action-bet-input-section">
          <div className="action-bet-input-row">
            <input
              type="number"
              className="action-bet-input"
              value={amount}
              onChange={e => { setAmount(e.target.value); setError('') }}
              onKeyDown={e => e.key === 'Enter' && submitRaise()}
              placeholder={`${raiseWord} ${chips(minRaiseTo)} – ${chips(maxRaiseTo)}`}
              min={minRaiseTo}
              max={maxRaiseTo}
            />
            <button className="btn-primary action-bet-submit-btn" onClick={submitRaise} disabled={!amount}>
              {legal.isBet ? 'Bet' : 'Raise'}
            </button>
          </div>
          {error && <span className="action-bet-error">{error}</span>}
          {presets.length > 0 && (
            <div className="action-quick-bets">
              {presets.map(p => (
                <button
                  key={p.label}
                  className="btn-ghost action-quick-bet-btn"
                  onClick={() => { setAmount(String(p.value)); setError('') }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="action-buttons">
        <button className="btn-danger action-btn action-fold" onClick={() => send('fold')}>
          Fold
        </button>
        {legal.canCheck && (
          <button className="btn-ghost action-btn action-check" onClick={() => send('check')}>
            Check
          </button>
        )}
        {legal.canCall && (
          <button className="btn-success action-btn action-call" onClick={() => send('call')}>
            {legal.isCallAllIn ? `Call all-in ${chips(callAmount)}` : `Call ${chips(callAmount)}`}
          </button>
        )}
        {legal.canAllIn && (
          <button className="btn-allin action-btn action-allin" onClick={() => send('allin')}>
            All-in {chips(maxRaiseTo)}
          </button>
        )}
      </div>
    </div>
  )
}
