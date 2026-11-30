import { lazy, Suspense, useState } from 'react'
import { Bookmark, RotateCcw, Share2, Sparkles, X } from 'lucide-react'
import { encodeSession, Session } from '../engine/generator'
import { shareSession } from '../recent'
import { Cover } from '../figure/Cover'
import { Category, CAT_META, MOVE_BY_ID } from '../data/moves'
import { sessionMix, TypeMix } from '../ui/TypeMix'
import { fmtDur } from './format'
import { SaveSheet } from '../ui/SaveSheet'

const FigureReal = lazy(() => import('../figure/FigureReal'))

interface Props {
  session: Session
  title: string
  onAgain: () => void
  onNew: () => void
  onHome: () => void
  savedName: string | null
  onSave: (name: string) => void
  onUnsave: () => void
}

export function Done({ session, title, onAgain, onNew, onHome, savedName, onSave, onUnsave }: Props) {
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const ids = [...new Set(session.steps.map((s) => s.move.id))]
  const mix = sessionMix(session)
  const cats = (Object.keys(mix) as Category[]).sort((a, b) => mix[b]! - mix[a]!)
  const rest = MOVE_BY_ID['savasana']
  return (
    <main className="screen done">
      <button className="icon-btn done-close" onClick={onHome} aria-label="Home">
        <X size={20} />
      </button>
      <div className="done-stage">
        <Suspense fallback={<Cover id={rest.id} eager />}>
          <FigureReal anim={rest.anim} tempo={rest.tempo} orbit={false} fallback={<Cover id={rest.id} eager />} />
        </Suspense>
      </div>
      <div className="done-copy">
        <p className="eyebrow">Session complete</p>
        <h1>That's a wrap.</h1>
        <p className="muted">{fmtDur(session.totalSecs)} · {ids.length} moves</p>
      </div>
      {/* Where the time went, by move type. */}
      <div className="done-mix">
        <TypeMix mix={mix} className="tall" />
        <ul className="mix-legend">
          {cats.map((c) => (
            <li key={c}>
              <i style={{ background: CAT_META[c].color }} />
              {CAT_META[c].label}
              <span>{Math.max(1, Math.round(mix[c]! / 60))} min</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="done-actions">
        <button className="cta" onClick={onNew}>
          <Sparkles size={19} /> New session
        </button>
        <div className="btn-trio">
          <button className={`ghost-btn ${savedName ? 'is-saved' : ''}`} onClick={() => (savedName ? onUnsave() : setSaving(true))} aria-pressed={!!savedName}>
            <Bookmark size={18} fill={savedName ? 'currentColor' : 'none'} /> {savedName ? 'Saved' : 'Save'}
          </button>
          <button className="ghost-btn" onClick={onAgain}>
            <RotateCcw size={18} /> Repeat
          </button>
          <button
            className="ghost-btn"
            onClick={async () => {
              const r = await shareSession(encodeSession(session), `Flow: ${title}`)
              setNote(r === 'copied' ? 'Link copied' : r === 'failed' ? 'Could not share' : null)
            }}
          >
            <Share2 size={18} /> {note ?? 'Share'}
          </button>
        </div>
      </div>
      {saving && <SaveSheet initial={title} onSave={onSave} onClose={() => setSaving(false)} />}
    </main>
  )
}
