import { useState, useEffect } from 'react'          // React's tools
import './App.css'
import { properties, sequences, units, items } from './data/sampleData'   // your data

function PropertyCard({ property, onOpen }) {
  return (
    <button className="card" onClick={onOpen}>
      <div className="card-top">
        <span className="card-name">{property.name}</span>
        <span className="card-kind">{property.kind}</span>
      </div>
      <div className="stats">
        <div>
          <div className="stat-num">{property.units}</div>
          <div className="stat-label">units</div>
        </div>
        <div>
          <div className="stat-num">{property.openItems}</div>
          <div className="stat-label">open items</div>
        </div>
        <div>
          <div className="stat-num warn">{property.piecesOwed}</div>
          <div className="stat-label">pieces owed</div>
        </div>
      </div>
    </button>
  )
}

const statusLabels = { complete: 'Complete', active: 'In progress', upcoming: 'Upcoming' }

function SequenceCard({ sequence, onOpen }) {
  return (
    <button className={'card seq-' + sequence.status} onClick={onOpen}>
      <div className="card-top">
        <span className="card-name">{sequence.name} · {sequence.units} units</span>
        <span className={'pill pill-' + sequence.status}>{statusLabels[sequence.status]}</span>
      </div>
      <div className="seq-sub">Units {sequence.range} · delivery {sequence.delivery}</div>
      <div className="bar">
        <div className="bar-fill" style={{ width: sequence.pct + '%' }}></div>
      </div>
      <div className="seq-stats">
        <span><strong>{sequence.openItems}</strong> open items</span>
        <span><strong>{sequence.received}/{sequence.expected}</strong> received</span>
        <span className="owed"><strong>{sequence.owed}</strong> owed</span>
      </div>
    </button>
  )
}

function unitStats(unitId, itemList) {
  const counted = itemList.filter((it) => it.unitId === unitId && it.status !== 'Deferred')
  const done = counted.filter((it) => it.status === 'Done').length
  const open = counted.length - done
  const pct = counted.length ? Math.round((done / counted.length) * 100) : 0
  return { open, pct }
}

function UnitTile({ unit, stats, onOpen }) {
  let tileClass = 'tile'
  if (stats.pct === 100) tileClass = 'tile tile-done'
  else if (stats.pct > 0) tileClass = 'tile tile-progress'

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

function ItemRow({ item, onSetStatus }) {
  const done = item.status === 'Done'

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
        <span className="item-meta">{item.meta}</span>
      </div>
      <button className={'pill ' + statusClasses[item.status]} onClick={nextStatus}>
        {item.status}
      </button>
    </div>
  )
}

const areaOrder = ['Living Room', 'Dining', 'Primary Bedroom', 'Guest Bath', 'Entry']

function UnitPage({ property, sequence, unit, itemList, onSetStatus, onBack }) {
  const unitItems = itemList.filter((it) => it.unitId === unit.id)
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
        {areaOrder.map((area) => {
          const areaItems = unitItems.filter((it) => it.area === area)
          if (areaItems.length === 0) return null
          return (
            <div key={area} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div className="area-label">{area}</div>
              {areaItems.map((item) => (
                <ItemRow key={item.id} item={item} onSetStatus={onSetStatus} />
              ))}
            </div>
          )
        })}
      </main>
    </div>
  )
}

function SequencePage({ property, sequence, itemList, onSetStatus, onBack }) {
  const [selectedUnitId, setSelectedUnitId] = useState(null)
  const sequenceUnits = units.filter((u) => u.sequenceId === sequence.id)
  const selectedUnit = sequenceUnits.find((u) => u.id === selectedUnitId)
  if (selectedUnit) {
    return <UnitPage property={property} sequence={sequence} unit={selectedUnit} itemList={itemList} onSetStatus={onSetStatus} onBack={() => setSelectedUnitId(null)} />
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
        <p className="muted">{sequence.units} units · delivery {sequence.delivery}</p>
        {sequenceUnits.length === 0 && <p className="muted">No units added yet.</p>}
        <div className="tile-grid">
          {sequenceUnits.map((unit) => (
            <UnitTile key={unit.id} unit={unit} stats={unitStats(unit.id, itemList)} onOpen={() => setSelectedUnitId(unit.id)} />
          ))}
        </div>
      </main>
    </div>
  )
}

function PropertyPage({ property, itemList, onSetStatus, onBack }) {
  const [selectedSeqId, setSelectedSeqId] = useState(null)
  const propertySequences = sequences.filter((s) => s.propertyId === property.id)
  const selectedSeq = propertySequences.find((s) => s.id === selectedSeqId)
  if (selectedSeq) {
    return <SequencePage property={property} sequence={selectedSeq} itemList={itemList} onSetStatus={onSetStatus} onBack={() => setSelectedSeqId(null)} />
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
        <p className="muted">{property.units} units · {propertySequences.length} sequences</p>
        {propertySequences.map((sequence) => (
          <SequenceCard key={sequence.id} sequence={sequence} onOpen={() => setSelectedSeqId(sequence.id)} />
        ))}
      </main>
    </div>
  )
}

export default function App() {
  const [selectedId, setSelectedId] = useState(null)
  const [itemList, setItemList] = useState(() => {
    const saved = localStorage.getItem('scopeout-items')
    return saved ? JSON.parse(saved) : items
  })

    useEffect(() => {
    localStorage.setItem('scopeout-items', JSON.stringify(itemList))
  }, [itemList])

  function setItemStatus(itemId, newStatus) {
    setItemList(itemList.map((it) => (it.id === itemId ? { ...it, status: newStatus } : it)))
  }
  const selected = properties.find((p) => p.id === selectedId)
  if (selected) {
    return <PropertyPage property={selected} itemList={itemList} onSetStatus={setItemStatus} onBack={() => setSelectedId(null)} />
  }
  return (
    <div className="app">
      <header className="header">
        <div className="header-title">My properties</div>
      </header>

      <main className="screen">
        <p className="muted">{properties.length} properties · same GC</p>
        {properties.map((property) => (
          <PropertyCard key={property.id} property={property} onOpen={() => setSelectedId(property.id)} />
        ))}
      </main>
    </div>
  )
}
