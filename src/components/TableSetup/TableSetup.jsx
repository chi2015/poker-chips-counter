import React, { useState } from 'react'
import { useGame } from '../../store/gameStore.jsx'
import { blindsForLevel } from '../../engine/blinds.js'
import { chips } from '../../utils/format.js'
import './TableSetup.css'

const ANTES = [
  { value: 'none', label: 'No ante', hint: 'Only the small and big blind are posted' },
  { value: 'bb', label: 'Big blind ante', hint: 'The big blind also posts an ante of one big blind for the table' },
]

const MODES = [
  { value: 'timer', label: 'Timer', hint: 'Blinds go up when the level clock runs out' },
  { value: 'orbit', label: 'Every orbit', hint: 'Blinds go up once every player has paid the big blind' },
]

export default function TableSetup() {
  const { dispatch } = useGame()
  const [form, setForm] = useState({
    name: '',
    buyIn: '1000',
    smallBlind: '5',
    bigBlind: '10',
    mode: 'timer',
    levelMinutes: '15',
    ante: 'none',
  })
  const [errors, setErrors] = useState({})

  function set(name, value) {
    setForm(prev => {
      const next = { ...prev, [name]: value }
      // Suggest starting blinds of about 1% of the stack.
      if (name === 'buyIn' && Number(value) > 0) {
        next.bigBlind = String(Math.max(2, Math.round(Number(value) / 100)))
        next.smallBlind = String(Math.max(1, Math.floor(Number(next.bigBlind) / 2)))
      }
      return next
    })
    setErrors(prev => ({ ...prev, [name]: '' }))
  }

  const onChange = e => set(e.target.name, e.target.value)

  function validate() {
    const errs = {}
    const sb = Number(form.smallBlind)
    const bb = Number(form.bigBlind)
    if (!form.name.trim()) errs.name = 'Table name is required'
    if (!(Number(form.buyIn) > 0)) errs.buyIn = 'Starting chips must be > 0'
    if (!(sb > 0) || !Number.isInteger(sb)) errs.smallBlind = 'Whole number > 0'
    if (!(bb > sb) || !Number.isInteger(bb)) errs.bigBlind = 'Must be a whole number > small blind'
    if (form.mode === 'timer' && !(Number(form.levelMinutes) >= 1)) errs.levelMinutes = 'At least 1 minute'
    return errs
  }

  function handleSubmit(e) {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length > 0) return setErrors(errs)
    dispatch({
      type: 'CREATE_TABLE',
      payload: {
        name: form.name.trim(),
        buyIn: Number(form.buyIn),
        smallBlind: Number(form.smallBlind),
        bigBlind: Number(form.bigBlind),
        mode: form.mode,
        levelMinutes: Number(form.levelMinutes),
        ante: form.ante,
      },
    })
  }

  const start = { sb: Number(form.smallBlind) || 0, bb: Number(form.bigBlind) || 0 }
  const preview = start.bb > start.sb && start.sb > 0
    ? [0, 1, 2, 3, 4, 5].map(i => blindsForLevel(start, i))
    : []

  return (
    <div className="table-setup screen">
      <div className="screen-header">
        <button className="back-btn" onClick={() => dispatch({ type: 'NAVIGATE', payload: 'home' })}>← Back</button>
        <h1 className="screen-title">New Table</h1>
      </div>

      <form onSubmit={handleSubmit} className="table-setup-form card">
        <div className="form-group">
          <label htmlFor="name">Table Name</label>
          <input id="name" name="name" type="text" value={form.name} onChange={onChange}
            placeholder="e.g. Friday Night Game" autoFocus />
          {errors.name && <span className="field-error">{errors.name}</span>}
        </div>

        <div className="form-group">
          <label htmlFor="buyIn">Starting Chips</label>
          <input id="buyIn" name="buyIn" type="number" min="1" value={form.buyIn} onChange={onChange} />
          {errors.buyIn && <span className="field-error">{errors.buyIn}</span>}
        </div>

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="smallBlind">Small Blind</label>
            <input id="smallBlind" name="smallBlind" type="number" min="1" value={form.smallBlind} onChange={onChange} />
            {errors.smallBlind && <span className="field-error">{errors.smallBlind}</span>}
          </div>
          <div className="form-group">
            <label htmlFor="bigBlind">Big Blind</label>
            <input id="bigBlind" name="bigBlind" type="number" min="2" value={form.bigBlind} onChange={onChange} />
            {errors.bigBlind && <span className="field-error">{errors.bigBlind}</span>}
          </div>
        </div>

        <div className="form-group">
          <label>Blinds go up</label>
          <div className="mode-options">
            {MODES.map(m => (
              <button
                key={m.value}
                type="button"
                className={`mode-option${form.mode === m.value ? ' mode-option--selected' : ''}`}
                onClick={() => set('mode', m.value)}
              >
                <span className="mode-option-label">{m.label}</span>
                <span className="mode-option-hint">{m.hint}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="form-group">
          <label>Ante</label>
          <div className="mode-options">
            {ANTES.map(a => (
              <button
                key={a.value}
                type="button"
                className={`mode-option${form.ante === a.value ? ' mode-option--selected' : ''}`}
                onClick={() => set('ante', a.value)}
              >
                <span className="mode-option-label">{a.label}</span>
                <span className="mode-option-hint">{a.hint}</span>
              </button>
            ))}
          </div>
        </div>

        {form.mode === 'timer' && (
          <div className="form-group">
            <label htmlFor="levelMinutes">Level Duration (minutes)</label>
            <input id="levelMinutes" name="levelMinutes" type="number" min="1" value={form.levelMinutes} onChange={onChange} />
            {errors.levelMinutes && <span className="field-error">{errors.levelMinutes}</span>}
          </div>
        )}

        {preview.length > 0 && (
          <div className="form-group">
            <label>Blind structure</label>
            <div className="mtt-blinds-info">
              {preview
                .map((b, i) => `L${i + 1} ${chips(b.sb)}/${chips(b.bb)}${form.ante === 'bb' ? `/${chips(b.bb)}` : ''}`)
                .join(' · ')}{' '}
              · …
              {form.ante === 'bb' && <div>Shown as small blind / big blind / ante.</div>}
            </div>
          </div>
        )}

        <button type="submit" className="btn-primary table-setup-submit">
          Continue to Player Setup →
        </button>
      </form>
    </div>
  )
}
