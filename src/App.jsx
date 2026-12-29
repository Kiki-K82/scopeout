import { useState, useEffect, useRef } from 'react'          // React's tools
import './App.css'
import { sampleData } from './data/sampleData'   // your data
import { supabase } from './supabaseClient'
import DocViewer from './DocViewer'

function propertyStats(propertyId, data) {
  const seqIds = data.sequences.filter((s) => s.propertyId === propertyId).map((s) => s.id)
  const unitIds = data.units.filter((u) => seqIds.includes(u.sequenceId)).map((u) => u.id)
  const open = data.items.filter(
    (it) => unitIds.includes(it.unitId) && it.status !== 'Done' && it.status !== 'Deferred'
  ).length
  return { sequences: seqIds.length, units: unitIds.length, open: open }
}

function PropertyCard({ property, stats, onOpen }) {
  return (
    <button className="card" onClick={onOpen}>
      <div className="card-top">
        <span className="card-name">{property.name}</span>
        <span className="card-kind">{property.kind}</span>
      </div>
      <div className="stats">
        <div>
          <div className="stat-num">{stats.units}</div>
          <div className="stat-label">units</div>
        </div>
        <div>
          <div className="stat-num">{stats.open}</div>
          <div className="stat-label">open items</div>
        </div>
        <div>
          <div className="stat-num">{stats.sequences}</div>
          <div className="stat-label">sequences</div>
        </div>
      </div>
    </button>
  )
}

const statusLabels = { complete: 'Complete', active: 'In progress', upcoming: 'Upcoming', unscheduled: 'Coordinate' }

function formatDate(iso) {
  if (!iso) return ''
  return new Date(iso + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function sequenceStats(sequence, data) {
  const seqUnits = data.units.filter((u) => u.sequenceId === sequence.id)
  let open = 0
  let done = 0
  seqUnits.forEach((u) => {
    const s = unitStats(u.id, data.items)
    open += s.open
    done += s.done
  })
  const pct = open + done ? Math.round((done / (open + done)) * 100) : 100

  let status = 'upcoming'
  if (pct === 100) status = 'complete'
  else if (!sequence.start) status = 'unscheduled'
  else if (new Date() >= new Date(sequence.start + 'T00:00')) status = 'active'

  const dates = sequence.start
    ? formatDate(sequence.start) + ' – ' + formatDate(sequence.end)
    : sequence.note
  return { units: seqUnits.length, open, pct, status, dates }
}

function SequenceCard({ sequence, stats, onOpen }) {
  return (
    <button className={'card seq-' + stats.status} onClick={onOpen}>
      <div className="card-top">
        <span className="card-name">{sequence.name} · {stats.units} units</span>
        <span className={'pill pill-' + stats.status}>{statusLabels[stats.status]}</span>
      </div>
      <div className="seq-sub">{stats.dates}</div>
      <div className="bar">
        <div className="bar-fill" style={{ width: stats.pct + '%' }}></div>
      </div>
      <div className="seq-stats">
        <span><strong>{stats.open}</strong> open items</span>
        <span><strong>{stats.pct}%</strong> done</span>
      </div>
    </button>
  )
}

function unitStats(unitId, items) {
  const counted = items.filter((it) => it.unitId === unitId && it.status !== 'Deferred' && itemType(it) !== 'Existing')
  const done = counted.filter((it) => it.status === 'Done').length
  const open = counted.length - done
  const pct = counted.length ? Math.round((done / counted.length) * 100) : 100
  return { open, done, pct }
}

function buildSendText(property, sequences, data) {
  const rank = (area) => (areaOrder.indexOf(area) < 0 ? 99 : areaOrder.indexOf(area))
  const byArea = (a, b) => rank(a.area) - rank(b.area)
  const line = (it) => '• ' + it.area + ' – ' + it.text + (it.status !== 'Open' ? ' (' + it.status + ')' : '')
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const lines = []

  sequences.forEach((seq) => {
    const dates = sequenceStats(seq, data).dates
    lines.push(property.name + ' – ' + seq.name + ' open items' + (dates ? ' (' + dates + ')' : ''))
    lines.push('As of ' + today, '')

    let any = false
    data.units.filter((u) => u.sequenceId === seq.id).forEach((u) => {
      const open = data.items.filter((it) => it.unitId === u.id && it.status !== 'Done' && itemType(it) !== 'Existing')
      if (open.length === 0) return
      any = true
      const punch = open.filter((it) => itemType(it) === 'Punch').sort(byArea)
      const scope = open.filter((it) => itemType(it) === 'Scope').sort(byArea)
      lines.push(u.number)
      if (punch.length) {
        lines.push('Punch:')
        punch.forEach((it) => lines.push(line(it)))
        if (scope.length) lines.push('Scope:')
      }
      scope.forEach((it) => lines.push(line(it)))
      lines.push('')
    })
    if (!any) lines.push('No open items.', '')
  })

  return lines.join('\n').trim()
}

function UnitTile({ unit, stats, onOpen }) {
  let tileClass = 'tile'
  if (stats.pct === 100) tileClass = 'tile tile-done'
  else if (stats.pct > 0) tileClass = 'tile tile-progress'
  if (unit.note) tileClass += ' tile-flag'

  return (
    <button className={tileClass} onClick={onOpen}>
      <span className="tile-num">{unit.number}</span>
      <span className="tile-label">{stats.open > 0 ? stats.open + ' open' : 'Done'}</span>
    </button>
  )
}

const statusClasses = {
  'Open': 'pill-open',
  'In progress': 'pill-progress',
  'Waiting': 'pill-waiting',
  'Deferred': 'pill-deferred',
  'Done': 'pill-done',
}

const statusOrder = ['Open', 'In progress', 'Waiting', 'Deferred']

function ItemRow({ item, onSetStatus, onOpenLink, onDeleteItem }) {
  const done = item.status === 'Done'
  const metaText = (item.meta || '').replace(/^(Scope|Punch|Existing)\s*·?\s*/, '').replace(/^added$/, '')

  function toggleDone() {
    onSetStatus(item.id, done ? 'Open' : 'Done')
  }

  function nextStatus() {
    if (done) {
      onSetStatus(item.id, 'Open')
      return
    }
    const i = statusOrder.indexOf(item.status)
    onSetStatus(item.id, statusOrder[(i + 1) % statusOrder.length])
  }

  return (
    <div className={done ? 'item-row row-done' : 'item-row'}>
      <button className="check" onClick={toggleDone} aria-label={done ? 'Mark not done' : 'Mark done'}>
        {done ? '✓' : ''}
      </button>
      <div className="item-body">
        <span className="item-text">{item.text}</span>
        {metaText && <span className="item-meta">{metaText}</span>}
        {item.note && <div className="item-note">{item.note}</div>}
        {item.links && (
          <div className={'item-links' + (item.status === 'Done' ? ' links-done' : '')}>
            {item.links.map((link, i) => (
              <button key={i} className="item-link" onClick={() => onOpenLink(link)}>{link.label}</button>
            ))}
          </div>
        )}
        <button
          className="item-delete"
          onClick={() => {
            if (window.confirm('Delete "' + item.text + '"?')) onDeleteItem(item.id)
          }}
        >
          Delete
        </button>
      </div>
      <button className={'pill ' + statusClasses[item.status]} onClick={nextStatus}>
        {item.status}
      </button>
    </div>
  )
}

const areaOrder = ['Entry', 'Laundry', 'Kitchen', 'Dining', 'Living Room', 'Primary Bedroom', 'Primary Bath', 'Guest Bedroom', 'Guest Bath']

const itemTypes = ['Scope', 'Punch', 'Existing']

const roomCodes = {
  'Entry': 'ENT', 'Laundry': 'LAU', 'Kitchen': 'KIT', 'Dining': 'DIN',
  'Living Room': 'LIV', 'Primary Bedroom': 'MBD', 'Primary Bath': 'MBA',
  'Guest Bedroom': 'GBD', 'Guest Bath': 'GBA',
}

function itemType(item) {
  if (item.type) return item.type
  if (item.meta === 'Punch · added') return 'Punch'
  return 'Scope'
}

function AddItemPage({ unit, sequenceUnits, onSave, onCancel }) {
  const [text, setText] = useState('')
  const [type, setType] = useState('Punch')
  const [areas, setAreas] = useState([areaOrder[0]])
  function toggleArea(a) {
    if (areas.includes(a)) setAreas(areas.filter((x) => x !== a))
    else setAreas([...areas, a])
  }
  const [appliesTo, setAppliesTo] = useState('unit')
  const [picked, setPicked] = useState([])

  let targetUnits = [unit]
  if (appliesTo === 'sequence') targetUnits = sequenceUnits
  if (appliesTo === 'selected') targetUnits = sequenceUnits.filter((u) => picked.includes(u.id))

  function togglePick(unitId) {
    if (picked.includes(unitId)) setPicked(picked.filter((id) => id !== unitId))
    else setPicked([...picked, unitId])
  }

  function save() {
    const stamp = Date.now()
    const newItems = targetUnits.flatMap((u) =>
      areas.map((a, i) => ({
        id: 'new-' + stamp + '-' + u.id + '-' + i,
        unitId: u.id,
        area: a,
        type: type,
        text: text.trim(),
        meta: type + ' · added',
        status: 'Open',
      }))
    )
    onSave(newItems)
  }

  const count = targetUnits.length * areas.length
  const canSave = text.trim() !== '' && count > 0

  return (
    <div className="app">
      <header className="header">
        <button className="back-btn" onClick={onCancel} aria-label="Cancel">‹</button>
        <div>
          <div className="header-sub">Unit {unit.number}</div>
          <div className="header-title">Add item</div>
        </div>
      </header>

      <main className="screen">
        <div className="field">
          <label className="field-label" htmlFor="item-text">Item</label>
          <input
            id="item-text"
            className="text-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. Adjust closet door, rubs frame"
          />
        </div>

        <div className="field">
          <div className="field-label">Type</div>
          <div className="chips">
            {itemTypes.map((t) => (
              <button key={t} className={t === type ? 'chip chip-on' : 'chip'} onClick={() => setType(t)}>{t}</button>
            ))}
          </div>
        </div>

        <div className="field">
          <div className="field-label">Room</div>
          <div className="chips">
            {areaOrder.map((a) => (
              <button key={a} className={areas.includes(a) ? 'chip chip-on' : 'chip'} onClick={() => toggleArea(a)}>{a}</button>
            ))}
          </div>
        </div>

        <div className="field">
          <div className="field-label">Applies to</div>
          <button className={appliesTo === 'unit' ? 'option option-on' : 'option'} onClick={() => setAppliesTo('unit')}>
            <span>This unit only ({unit.number})</span><span>1</span>
          </button>
          <button className={appliesTo === 'selected' ? 'option option-on' : 'option'} onClick={() => setAppliesTo('selected')}>
            <span>Selected units</span><span>{picked.length} picked</span>
          </button>
          <button className={appliesTo === 'sequence' ? 'option option-on' : 'option'} onClick={() => setAppliesTo('sequence')}>
            <span>Whole sequence</span><span>{sequenceUnits.length} units</span>
          </button>

          {appliesTo === 'selected' && (
            <div className="pick-grid">
              {sequenceUnits.map((u) => (
                <button key={u.id} className={picked.includes(u.id) ? 'chip chip-on' : 'chip'} onClick={() => togglePick(u.id)}>{u.number}</button>
              ))}
            </div>
          )}
        </div>

        <button className="save-btn" onClick={save} disabled={!canSave}>
          {count === 1 ? 'Add 1 item' : 'Add ' + count + ' items'}
        </button>
      </main>
    </div>
  )
}

function PunchRow({ item, onSetStatus, onDeleteItem }) {
  const done = item.status === 'Done'

  function nextStatus() {
    if (done) return onSetStatus(item.id, 'Open')
    const i = statusOrder.indexOf(item.status)
    onSetStatus(item.id, statusOrder[(i + 1) % statusOrder.length])
  }

  return (
    <div className={done ? 'punch-row row-done' : 'punch-row'}>
      <button className="check check-sm" onClick={() => onSetStatus(item.id, done ? 'Open' : 'Done')} aria-label={done ? 'Mark not done' : 'Mark done'}>
        {done ? '✓' : ''}
      </button>
      <span className="punch-code">{roomCodes[item.area] || item.area}</span>
      <span className="punch-text">{item.text}</span>
      <button className={'pill pill-sm ' + statusClasses[item.status]} onClick={nextStatus}>{item.status}</button>
      <button className="punch-x" onClick={() => { if (window.confirm('Delete "' + item.text + '"?')) onDeleteItem(item.id) }} aria-label="Delete">✕</button>
    </div>
  )
}

function ExistingRow({ item, onMoveToScope, onDeleteItem }) {
  return (
    <div className="existing-row">
      <span className="punch-code">{roomCodes[item.area] || item.area}</span>
      <div className="existing-body">
        <span className="item-text">{item.text}</span>
        <div className="existing-actions">
          <button className="item-delete" onClick={() => { if (window.confirm('Move "' + item.text + '" to scope?')) onMoveToScope(item.id) }}>Move to scope</button>
          <button className="item-delete" onClick={() => { if (window.confirm('Delete "' + item.text + '"?')) onDeleteItem(item.id) }}>Delete</button>
        </div>
      </div>
    </div>
  )
}

function UnitPage({ property, sequence, unit, data, onSetStatus, onAddItems, onBack, onOpenLink, onDeleteItem, onMoveToScope }) {
  const [showAdd, setShowAdd] = useState(false)
  const unitItems = data.items.filter((it) => it.unitId === unit.id)
  const extraAreas = [...new Set(unitItems.map((it) => it.area))].filter((a) => !areaOrder.includes(a))
  const areas = [...areaOrder, ...extraAreas]
  const byRoom = (a, b) => areas.indexOf(a.area) - areas.indexOf(b.area)
  const punchItems = unitItems.filter((it) => itemType(it) === 'Punch').sort(byRoom)
  const scopeItems = unitItems.filter((it) => itemType(it) === 'Scope')
  const existingItems = unitItems.filter((it) => itemType(it) === 'Existing').sort(byRoom)
  const sequenceUnits = data.units.filter((u) => u.sequenceId === sequence.id)

  if (showAdd) {
    return (
      <AddItemPage
        unit={unit}
        sequenceUnits={sequenceUnits}
        onSave={(newItems) => {
          onAddItems(newItems)
          setShowAdd(false)
        }}
        onCancel={() => setShowAdd(false)}
      />
    )
  }

  return (

    <div className="app">
      <header className="header">
        <button className="back-btn" onClick={onBack} aria-label="Back">‹</button>
        <div>
          <div className="header-sub">{property.name} · {sequence.name}</div>
          <div className="header-title">Unit {unit.number}</div>
        </div>
      </header>

      <main className="screen">
        {unit.note && <p className="unit-note">{unit.note}</p>}
        <button className="add-btn" onClick={() => setShowAdd(true)}>+ Add item</button>
        {punchItems.length > 0 && (
          <div className="section">
            <div className="section-label section-punch">Punch · {punchItems.filter((it) => it.status !== 'Done').length} open</div>
            {punchItems.map((item) => (
              <PunchRow key={item.id} item={item} onSetStatus={onSetStatus} onDeleteItem={onDeleteItem} />
            ))}
          </div>
        )}
        {areas.map((area) => {
          const areaItems = scopeItems.filter((it) => it.area === area)
          if (areaItems.length === 0) return null
          return (
            <div key={area} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div className="area-label">{area}</div>
              {areaItems.map((item) => (
                <ItemRow key={item.id} item={item} onSetStatus={onSetStatus} onOpenLink={onOpenLink} onDeleteItem={onDeleteItem} />
              ))}
            </div>
          )
        })}
        {existingItems.length > 0 && (
          <div className="section">
            <div className="section-label section-existing">Existing conditions</div>
            {existingItems.map((item) => (
              <ExistingRow key={item.id} item={item} onMoveToScope={onMoveToScope} onDeleteItem={onDeleteItem} />
            ))}
          </div>
        )}
      </main>
    </div>
  )
}

function SequencePage({ onAddItems, property, sequence, data, onSetStatus, onBack, onOpenLink, onDeleteItem, onMoveToScope, onSendSequence }) {
  const [selectedUnitId, setSelectedUnitId] = useState(null)
  const sequenceUnits = data.units.filter((u) => u.sequenceId === sequence.id)
  const selectedUnit = sequenceUnits.find((u) => u.id === selectedUnitId)
  if (selectedUnit) {
    return <UnitPage property={property} sequence={sequence} unit={selectedUnit} data={data} onSetStatus={onSetStatus} onAddItems={onAddItems} onBack={() => setSelectedUnitId(null)} onOpenLink={onOpenLink} onDeleteItem={onDeleteItem} onMoveToScope={onMoveToScope} />
  }
  return (
    <div className="app">
      <header className="header">
        <button className="back-btn" onClick={onBack} aria-label="Back">‹</button>
        <div>
          <div className="header-sub">{property.name}</div>
          <div className="header-title">{sequence.name} · units</div>
        </div>
      </header>

      <main className="screen">
        <p className="muted">{sequenceStats(sequence, data).dates}</p>
        <button className="add-btn" onClick={() => onSendSequence(sequence.id)}>Send list</button>
        {sequenceUnits.length === 0 && <p className="muted">No units added yet.</p>}
        <div className="tile-grid">
          {sequenceUnits.map((unit) => (
            <UnitTile key={unit.id} unit={unit} stats={unitStats(unit.id, data.items)} onOpen={() => setSelectedUnitId(unit.id)} />
          ))}
        </div>
      </main>
    </div>
  )
}

const docGroups = ['Drawings', 'Specs', 'Scope', 'Install guides', 'Other']

function DocsPage({ property, documents, onUpload, onBack, onOpenDoc }) {
  const [group, setGroup] = useState('Drawings')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const propertyDocs = documents.filter((d) => d.propertyId === property.id)

  async function pickFiles(e) {
    const files = Array.from(e.target.files)
    e.target.value = ''
    if (files.length === 0) return
    setBusy(true)
    setError('')
    for (const file of files) {
      const problem = await onUpload(property.id, group, file)
      if (problem) {
        setError(file.name + ': ' + problem)
        break
      }
    }
    setBusy(false)
  }

  return (
    <div className="app">
      <header className="header">
        <button className="back-btn" onClick={onBack} aria-label="Back">‹</button>
        <div>
          <div className="header-sub">{property.name}</div>
          <div className="header-title">Documents</div>
        </div>
      </header>

      <main className="screen">
        <div className="field">
          <div className="field-label">Upload into</div>
          <div className="chips">
            {docGroups.map((g) => (
              <button key={g} className={g === group ? 'chip chip-on' : 'chip'} onClick={() => setGroup(g)}>{g}</button>
            ))}
          </div>
        </div>

        <label className="import-btn">
          {busy ? 'Uploading…' : '+ Upload PDF files'}
          <input type="file" accept="application/pdf" multiple onChange={pickFiles} hidden disabled={busy} />
        </label>
        {error && <p className="error">{error}</p>}

        {propertyDocs.length === 0 && <p className="muted">No documents yet.</p>}

        {docGroups.map((g) => {
          const groupDocs = propertyDocs.filter((d) => d.group === g)
          if (groupDocs.length === 0) return null
          return (
            <div key={g} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div className="area-label">{g}</div>
              {groupDocs.map((d) => (
                <button key={d.id} className="doc-row" onClick={() => onOpenDoc(d, 1)}>
                  <span className="doc-icon">PDF</span>
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span className="doc-name">{d.name}</span>
                    <span className="doc-meta">{(d.size / 1024 / 1024).toFixed(1)} MB</span>
                  </span>
                </button>
              ))}
            </div>
          )
        })}
      </main>
    </div>
  )
}

function SendPage({ property, data, startSeqId }) {
  const propertySequences = data.sequences.filter((s) => s.propertyId === property.id)
  const [picked, setPicked] = useState(startSeqId ? [startSeqId] : [])
  const [copied, setCopied] = useState(false)

  function togglePick(seqId) {
    if (picked.includes(seqId)) setPicked(picked.filter((id) => id !== seqId))
    else setPicked([...picked, seqId])
  }

  const chosen = propertySequences.filter((s) => picked.includes(s.id))
  const text = chosen.length ? buildSendText(property, chosen, data) : ''
  const subject = property.name + ' – open items'

  async function share() {
    try { await navigator.share({ title: subject, text }) } catch { /* closed the share sheet */ }
  }
  function email() {
    window.location.href = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text)
  }
  async function copy() {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="app">
      <header className="header">
        <div>
          <div className="header-sub">{property.name}</div>
          <div className="header-title">Send list</div>
        </div>
      </header>

      <main className="screen">
        <div className="field">
          <div className="field-label">Sequences</div>
          <div className="pick-grid">
            {propertySequences.map((s) => (
              <button key={s.id} className={picked.includes(s.id) ? 'chip chip-on' : 'chip'} onClick={() => togglePick(s.id)}>{s.name}</button>
            ))}
          </div>
        </div>

        {text ? <pre className="send-preview">{text}</pre> : <p className="muted">Pick one or more sequences.</p>}

        <div className="send-actions">
          {navigator.share && <button className="save-btn" onClick={share} disabled={!text}>Share</button>}
          <button className="send-btn" onClick={email} disabled={!text}>Email</button>
          <button className="send-btn" onClick={copy} disabled={!text}>{copied ? 'Copied ✓' : 'Copy'}</button>
        </div>
      </main>
    </div>
  )
}

function PropertyPage({ onAddItems, property, data, onSetStatus, onBack, onOpenLink, onDeleteItem, onMoveToScope, onSendSequence }) {
  const [selectedSeqId, setSelectedSeqId] = useState(null)
  const propertySequences = data.sequences.filter((s) => s.propertyId === property.id)
  const selectedSeq = propertySequences.find((s) => s.id === selectedSeqId)
  if (selectedSeq) {
    return <SequencePage property={property} sequence={selectedSeq} data={data} onSetStatus={onSetStatus} onAddItems={onAddItems} onBack={() => setSelectedSeqId(null)} onOpenLink={onOpenLink} onDeleteItem={onDeleteItem} onMoveToScope={onMoveToScope} onSendSequence={onSendSequence} />
  }
  return (
    <div className="app">
      <header className="header">
        <button className="back-btn" onClick={onBack} aria-label="Back">‹</button>
        <div>
          <div className="header-sub">{property.kind}</div>
          <div className="header-title">{property.name}</div>
        </div>
      </header>

      <main className="screen">
        <p className="muted">{propertySequences.length} sequences</p>
        {propertySequences.map((sequence) => (
          <SequenceCard key={sequence.id} stats={sequenceStats(sequence, data)} sequence={sequence} onOpen={() => setSelectedSeqId(sequence.id)} />
        ))}
      </main>
    </div>
  )
}



function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function signIn(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setError(error.message)
    setBusy(false)
  }

  return (
    <div className="app">
      <header className="header">
        <div className="header-title">ScopeOut</div>
      </header>
      <main className="screen">
        <form className="login-form" onSubmit={signIn}>
          <div className="field">
            <label className="field-label" htmlFor="email">Email</label>
            <input id="email" type="email" className="text-input" value={email}
              onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="password">Password</label>
            <input id="password" type="password" className="text-input" value={password}
              onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </div>
          {error && <p className="error">{error}</p>}
          <button className="save-btn" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </main>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(null)
  const [authReady, setAuthReady] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setAuthReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  const [selectedId, setSelectedId] = useState(null)
  const [tab, setTab] = useState('units')
  const [viewer, setViewer] = useState(null)
  const [sendSeqId, setSendSeqId] = useState(null)
  const [data, setData] = useState(null)
  const [syncStatus, setSyncStatus] = useState('synced')
  const [dirty, setDirty] = useState(false)
  const latestData = useRef(null)
  // When someone logs in: show this device's copy right away, then check the cloud
  useEffect(() => {
    if (!session) {
      setData(null)
      return
    }
    const key = 'scopeout-data-' + session.user.id
    const saved = localStorage.getItem(key)
    const localDirty = localStorage.getItem(key + '-dirty') === 'true'
    setData(saved ? JSON.parse(saved) : null)
    setDirty(localDirty)
    loadFromCloud(session.user.id, localDirty, !!saved)
  }, [session])

  // Whenever the data changes: save it on this device, with its "not uploaded yet" flag
  useEffect(() => {
    latestData.current = data
    if (session && data) {
      const key = 'scopeout-data-' + session.user.id
      localStorage.setItem(key, JSON.stringify(data))
      localStorage.setItem(key + '-dirty', String(dirty))
    }
  }, [data, dirty, session])

  // Upload 1.5 seconds after the last change
  useEffect(() => {
    if (!session || !data || !dirty) return
    const timer = setTimeout(() => uploadData(data), 1500)
    return () => clearTimeout(timer)
  }, [data, dirty, session])

  // When the phone gets signal back: upload anything that's waiting
  useEffect(() => {
    function goOnline() {
      if (dirty && data) uploadData(data)
    }
    window.addEventListener('online', goOnline)
    return () => window.removeEventListener('online', goOnline)
  }, [dirty, data])

  async function uploadData(dataToSave) {
    if (!navigator.onLine) {
      setSyncStatus('offline')
      return
    }
    setSyncStatus('syncing')
    const { error } = await supabase.from('user_data').upsert({
      user_id: session.user.id,
      data: dataToSave,
      updated_at: new Date().toISOString(),
    })
    if (error) {
      setSyncStatus('error')
      return
    }
    // Only mark as synced if nothing changed while uploading
    if (latestData.current === dataToSave) setDirty(false)
    setSyncStatus('synced')
  }

  async function loadFromCloud(userId, localDirty, hasLocal) {
    if (!navigator.onLine) {
      setSyncStatus('offline')
      if (!hasLocal) setData(sampleData)
      return
    }
    setSyncStatus('syncing')
    const { data: row, error } = await supabase
      .from('user_data')
      .select('data')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) {
      setSyncStatus('error')
      if (!hasLocal) setData(sampleData)
      return
    }
    if (row && !localDirty) {
      setData(row.data)
      setDirty(false)
      setSyncStatus('synced')
      return
    }
    if (!row && !hasLocal) setData(sampleData)
    setDirty(true)
  }

  function setItemStatus(itemId, newStatus) {
    setData({ ...data, items: data.items.map((it) => (it.id === itemId ? { ...it, status: newStatus } : it)) })
    setDirty(true)
  }

  function deleteItem(itemId) {
    setData((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== itemId),
    }))
    setDirty(true)
  }

  function moveToScope(itemId) {
    setData((prev) => ({
      ...prev,
      items: prev.items.map((it) =>
        it.id === itemId
          ? { ...it, type: 'Scope', status: 'Open', meta: 'Scope · from existing conditions' }
          : it
      ),
    }))
    setDirty(true)
  }

  function sendSequence(seqId) {
    setSendSeqId(seqId)
    setTab('send')
  }

  function addItems(newItems) {
    setData({ ...data, items: [...data.items, ...newItems] })
    setDirty(true)
  }

  function importFile(e) {
    const file = e.target.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result)
        if (imported.type === 'scopeout-links') {
          setData((prev) => ({
            ...prev,
            items: prev.items.map((it) => ({
              ...it,
              links: imported.links[it.id] || it.links,
              note: imported.notes[it.id] || it.note,
            })),
          }))
          setDirty(true)
          alert('Links added to ' + Object.keys(imported.links).length + ' items.')
          return
        }
        if (!imported.properties || !imported.items) throw new Error('This is not a ScopeOut data file.')
        if (!window.confirm('Replace ALL data in this account with "' + file.name + '"?')) return
        setData(imported)
        setDirty(true)
        setSelectedId(null)
      } catch (err) {
        alert('Could not import: ' + err.message)
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  async function uploadDocument(propertyId, group, file) {
    if (!navigator.onLine) return 'You are offline. Upload when you have signal.'
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const path = session.user.id + '/' + propertyId + '/' + Date.now() + '-' + safeName
    const { error } = await supabase.storage
      .from('documents')
      .upload(path, file, { contentType: file.type || 'application/pdf' })
    if (error) return error.message

    const doc = { id: 'doc-' + Date.now(), propertyId, group, name: file.name, path, size: file.size }
    setData((prev) => ({ ...prev, documents: [...(prev.documents || []), doc] }))
    setDirty(true)
    return null
  }

  function openLink(link) {
    const clean = (s) => s.toLowerCase().replace(/[\s_-]+/g, '')
    const doc = (data.documents || []).find((d) => clean(d.name) === clean(link.file))
    if (!doc) {
      alert('Upload ' + link.file + ' in the Docs tab first.')
      return
    }
    setViewer({ doc, page: link.page })
  }

  function syncNow() {
    if (dirty) uploadData(data)
    else loadFromCloud(session.user.id, false, true)
  }

  const syncLabels = {
    synced: 'Synced',
    syncing: 'Syncing…',
    offline: 'Offline – saved',
    error: 'Sync error – retry',
  }

  if (!authReady) return null
  if (!session) return <LoginPage />
  if (!data) {
    return (
      <div className="app">
        <main className="screen">
          <p className="muted">Loading…</p>
        </main>
      </div>
    )
  }

  const selected = data.properties.find((p) => p.id === selectedId)
  if (selected) {
    return (
      <div className="with-tabs">
        <div style={{ display: tab === 'units' ? 'block' : 'none' }}>
          <PropertyPage property={selected} data={data} onSetStatus={setItemStatus} onAddItems={addItems} onBack={() => setSelectedId(null)} onOpenLink={openLink} onDeleteItem={deleteItem} onMoveToScope={moveToScope} onSendSequence={sendSequence} />
        </div>
        {tab === 'docs' && (
          <DocsPage property={selected} documents={data.documents || []} onUpload={uploadDocument} onBack={() => setTab('units')} onOpenDoc={(doc, page) => setViewer({ doc, page })} />
        )}
        {tab === 'send' && <SendPage key={sendSeqId || 'all'} property={selected} data={data} startSeqId={sendSeqId} />}

        <button className={'sync-btn sync-float sync-' + syncStatus} onClick={syncNow}>{syncLabels[syncStatus]}</button>

        <nav className="tab-bar" aria-label="Sections">
          <button className="tab-btn" onClick={() => setSelectedId(null)}>Properties</button>
          <button className={tab === 'units' ? 'tab-btn tab-on' : 'tab-btn'} onClick={() => setTab('units')}>Units</button>
          <button className={tab === 'send' ? 'tab-btn tab-on' : 'tab-btn'} onClick={() => { setSendSeqId(null); setTab('send') }}>Send</button>
          <button className={tab === 'docs' ? 'tab-btn tab-on' : 'tab-btn'} onClick={() => setTab('docs')}>Docs</button>
        </nav>
        {viewer && (
          <DocViewer
            key={viewer.doc.id + '-' + viewer.page}
            doc={viewer.doc}
            startPage={viewer.page}
            onClose={() => setViewer(null)}
          />
        )}
      </div>
    )
  }
  return (
    <div className="app">
      <header className="header">
        <div className="header-row">
          <div className="header-title">My properties</div>
          <button className={'sync-btn sync-' + syncStatus} onClick={syncNow}>{syncLabels[syncStatus]}</button>
          <button className="signout-btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </header>

      <main className="screen">
        <p className="muted">{data.properties.length} properties · same GC</p>
        {data.properties.map((property) => (
          <PropertyCard key={property.id} property={property} stats={propertyStats(property.id, data)} onOpen={() => { setSelectedId(property.id); setTab('units') }} />
        ))}
        <label className="import-btn">
          Import data file
          <input type="file" accept=".json,application/json" onChange={importFile} hidden />
        </label>
      </main>
    </div >
  )
}
