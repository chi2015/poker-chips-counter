/* global __APP_VERSION__ */
import React from 'react'
import { useGame } from '../../store/gameStore.jsx'
import { currentBlinds, alivePlayers } from '../../engine/poker.js'
import { chips } from '../../utils/format.js'
import './Home.css'

export default function Home() {
  const { state, dispatch } = useGame()

  function handleNewTable() {
    dispatch({ type: 'NAVIGATE', payload: 'tableSetup' })
  }

  function handleDeleteTable(e, tableId) {
    e.stopPropagation()
    if (window.confirm('Delete this table? This cannot be undone.')) {
      dispatch({ type: 'DELETE_TABLE', payload: tableId })
    }
  }

  function handleOpenTable(e, tableId) {
    e.stopPropagation()
    dispatch({ type: 'OPEN_TABLE', payload: tableId })
  }

  function describe(table) {
    const { sb, bb, ante } = currentBlinds(table)
    const alive = alivePlayers(table).length
    const total = table.players.length
    return {
      blinds: `Level ${table.levelIndex + 1} · ${chips(sb)}/${chips(bb)}${ante > 0 ? `/${chips(ante)}` : ''}`,
      mode: table.mode === 'timer' ? `${table.levelMinutes} min levels` : 'Blinds up every orbit',
      players: table.status === 'setup'
        ? `${total} player${total !== 1 ? 's' : ''}`
        : `${alive}/${total} players left`,
      status: table.status === 'finished'
        ? `Winner: ${table.players.find(p => p.id === table.winnerId)?.name ?? '—'}`
        : table.status === 'playing' ? `Hand #${table.hand?.number ?? 1}` : null,
    }
  }

  return (
    <div className="home-screen screen">
      <div className="home-header">
        <div className="home-logo">
          <span className="home-logo-icon">♠</span>
          <h1 className="home-title">Poker Chips</h1>
        </div>
        <button className="btn-primary home-new-btn" onClick={handleNewTable}>
          + New Table
        </button>
      </div>

      {state.tables.length === 0 ? (
        <div className="home-empty">
          <div className="home-empty-icon">🃏</div>
          <p className="home-empty-text">No tables yet</p>
          <p className="home-empty-sub">Create a new table to get started</p>
          <button className="btn-primary home-empty-btn" onClick={handleNewTable}>
            Create Table
          </button>
        </div>
      ) : (
        <div className="home-tables">
          <h2 className="home-section-title">Saved Tables</h2>
          <div className="home-table-list">
            {state.tables.map(table => {
              const info = describe(table)
              return (
              <div key={table.id} className="home-table-card card">
                <div className="home-table-info">
                  <div className="home-table-name">{table.name}</div>
                  <div className="home-table-meta">
                    <span className="home-table-blinds">{info.blinds}</span>
                    <span className="home-table-buyin">{info.mode}</span>
                    <span className="home-table-players">{info.players}</span>
                    {info.status && <span className="home-table-stage">{info.status}</span>}
                  </div>
                </div>
                <div className="home-table-actions">
                  <button
                    className={`${table.status === 'setup' ? 'btn-outline-gold' : 'btn-primary'} home-table-btn`}
                    onClick={(e) => handleOpenTable(e, table.id)}
                  >
                    {table.status === 'setup' ? 'Setup' : table.status === 'finished' ? 'Results' : 'Resume'}
                  </button>
                  <button
                    className="btn-danger home-table-btn home-table-del"
                    onClick={(e) => handleDeleteTable(e, table.id)}
                  >
                    ✕
                  </button>
                </div>
              </div>
              )
            })}
          </div>
        </div>
      )}
      <div className="home-version">Version {__APP_VERSION__}</div>
    </div>
  )
}
