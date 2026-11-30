import { useMemo, useState } from 'react'
import { Cable, ChevronLeft, Dumbbell, EyeOff, Heart, LayoutGrid, Search, X } from 'lucide-react'
import { Category, CAT_META, Move, MOVES } from '../data/moves'
import { Cover } from '../figure/Cover'
import { Prefs } from '../engine/generator'
import { MoveSheet } from '../ui/MoveSheet'
import { CAT_ICON } from '../ui/icons'

const ORDER: Category[] = ['breath', 'warmup', 'strength', 'core', 'pilates', 'yoga', 'stretch', 'rest']
type TypeFilter = Category | 'all' | 'hidden'

/** Breath pattern as a short badge, e.g. 4·7·8. */
const patternOf = (m: Move) => m.pattern?.map((p) => p.secs).join('·')

export function Library({ prefs, onPrefs, onBack }: { prefs: Prefs; onPrefs: (p: Prefs) => void; onBack: () => void }) {
  const [open, setOpen] = useState<Move | null>(null)
  const [type, setType] = useState<TypeFilter>('all')
  const [fav, setFav] = useState(false)
  const [gear, setGear] = useState<'dumbbells' | 'band' | null>(null)
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return MOVES.filter(
      (m) =>
        (type === 'all' || (type === 'hidden' ? prefs.hidden.includes(m.id) : m.cat === type)) &&
        (!fav || prefs.fav.includes(m.id)) &&
        (!gear || m.equipment === gear) &&
        (!needle || m.name.toLowerCase().includes(needle) || CAT_META[m.cat].label.toLowerCase().includes(needle)),
    )
  }, [type, fav, gear, q, prefs.fav, prefs.hidden])
  const types: { id: TypeFilter; label: string; icon: typeof Heart; color?: string }[] = [
    { id: 'all', label: 'All', icon: LayoutGrid },
    ...ORDER.map((c) => ({ id: c as TypeFilter, label: CAT_META[c].label, icon: CAT_ICON[c], color: CAT_META[c].color })),
    { id: 'hidden', label: 'Hidden', icon: EyeOff },
  ]

  return (
    <main className="screen library">
      <header className="topbar">
        <button className="icon-btn" onClick={onBack} aria-label="Back">
          <ChevronLeft size={22} />
        </button>
        <div className="topbar-title">Move library</div>
        <span className="icon-spacer" />
      </header>

      <label className="search">
        <Search size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${MOVES.length} moves`} />
        {q && (
          <button onClick={() => setQ('')} aria-label="Clear search">
            <X size={16} />
          </button>
        )}
      </label>

      <div className="type-grid" role="radiogroup" aria-label="Move type">
        {types.map((o) => (
          <button
            key={o.id}
            role="radio"
            aria-checked={type === o.id}
            className={type === o.id ? 'on' : ''}
            style={o.color ? { ['--c' as string]: o.color } : undefined}
            onClick={() => setType(o.id)}
          >
            <o.icon size={17} strokeWidth={2.2} />
            {o.label}
          </button>
        ))}
      </div>
      <div className="lib-toggles">
        <button className={fav ? 'on' : ''} aria-pressed={fav} onClick={() => setFav(!fav)}>
          <Heart size={15} fill={fav ? 'currentColor' : 'none'} /> Favourites
        </button>
        <button className={gear === 'dumbbells' ? 'on' : ''} aria-pressed={gear === 'dumbbells'} onClick={() => setGear(gear === 'dumbbells' ? null : 'dumbbells')}>
          <Dumbbell size={15} /> Dumbbells
        </button>
        <button className={gear === 'band' ? 'on' : ''} aria-pressed={gear === 'band'} onClick={() => setGear(gear === 'band' ? null : 'band')}>
          <Cable size={15} /> Band
        </button>
      </div>
      <p className="lib-count">{list.length === MOVES.length ? `${list.length} moves` : `${list.length} of ${MOVES.length} moves`}</p>

      {list.length === 0 ? (
        <p className="empty">{fav && !prefs.fav.length ? 'No favourites yet. Open a move and tap the heart.' : type === 'hidden' && !prefs.hidden.length ? 'No hidden moves.' : 'No moves match.'}</p>
      ) : (
        <div className="lib-grid">
          {list.map((m) => {
            const isFav = prefs.fav.includes(m.id)
            const hidden = prefs.hidden.includes(m.id)
            const pat = patternOf(m)
            return (
              <button
                key={m.id}
                className={`lib-card ${hidden ? 'is-hidden' : ''}`}
                onClick={() => setOpen(m)}
                style={{ ['--c' as string]: CAT_META[m.cat].color }}
              >
                <span className="lib-fig">
                  <Cover id={m.id} tight />
                  {(isFav || hidden) && (
                    <span className="lib-flag">{isFav ? <Heart size={12} fill="currentColor" /> : <EyeOff size={12} />}</span>
                  )}
                  {pat && <span className="lib-pat">{pat}</span>}
                </span>
                <strong>
                  {(() => {
                    const Icon = CAT_ICON[m.cat]
                    return <Icon size={13} strokeWidth={2.4} aria-label={CAT_META[m.cat].label} />
                  })()}
                  {m.name}
                </strong>
              </button>
            )
          })}
        </div>
      )}

      {open && <MoveSheet move={open} prefs={prefs} onPrefs={onPrefs} onClose={() => setOpen(null)} />}
    </main>
  )
}
