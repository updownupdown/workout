import { useEffect, useState } from 'react'
import { Bookmark, ArrowLeftRight, ChevronLeft, Moon, Play, RefreshCw, Repeat, Share2, Shuffle, Sunrise, Wind, Zap, Flower } from 'lucide-react'
import { Block, encodeSession, Prefs, readyOf, Session, Step, swapMove } from '../engine/generator'
import { shareSession } from '../recent'
import { Cover } from '../figure/Cover'
import { CAT_META, Move } from '../data/moves'
import { fmtDur, stepLabel } from './format'
import { MoveSheet } from '../ui/MoveSheet'
import { SaveSheet } from '../ui/SaveSheet'
import { CatTag } from '../ui/CatTag'
import { Mix, TypeMix } from '../ui/TypeMix'

interface Props {
  session: Session
  prefs: Prefs
  title: string
  onPrefs: (p: Prefs) => void
  onChange: (s: Session) => void
  onShuffle: () => void
  onBack: () => void
  onStart: () => void
  savedName: string | null
  onSave: (name: string) => void
  onUnsave: () => void
}

const BLOCK: Record<Block, { label: string; short: string; icon: typeof Wind }> = {
  open: { label: 'Arrive', short: 'Arrive', icon: Wind },
  warm: { label: 'Warm up', short: 'Warm', icon: Sunrise },
  main: { label: 'Main set', short: 'Main set', icon: Zap },
  cool: { label: 'Cool down', short: 'Cool', icon: Flower },
  close: { label: 'Rest', short: 'Rest', icon: Moon },
}

const INTENSITY_LABEL = { gentle: 'Gentle', steady: 'Steady', strong: 'Strong' }

/** Group steps into blocks, collapsing sided pairs into one row. */
function groupSteps(steps: Step[], ready: number) {
  const out: { block: Block; round?: number; secs: number; mix: Mix; items: { step: Step; sided: boolean }[] }[] = []
  for (const st of steps) {
    let g = out[out.length - 1]
    if (!g || g.block !== st.block || g.round !== st.round) {
      g = { block: st.block, round: st.round, secs: 0, mix: {}, items: [] }
      out.push(g)
    }
    g.secs += st.secs + ready
    g.mix[st.move.cat] = (g.mix[st.move.cat] ?? 0) + st.secs
    if (st.side === 'left') continue
    g.items.push({ step: st, sided: !!st.side })
  }
  return out
}

export function Preview({ session, prefs, title, onPrefs, onChange, onShuffle, onBack, onStart, savedName, onSave, onUnsave }: Props) {
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState<{ move: Move; block: Block; swappable: boolean } | null>(null)
  const groups = groupSteps(session.steps, readyOf(session.settings))
  const moveCount = new Set(session.steps.map((s) => s.move.id)).size
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(id)
  }, [toast])
  const share = async () => {
    const r = await shareSession(encodeSession(session), `Flow: ${title}`)
    if (r === 'copied') setToast('Link copied')
    else if (r === 'failed') setToast('Could not share')
  }
  const swap = (id: string, block: Block) => onChange(swapMove(session, id, block))

  return (
    <main className="screen preview">
      <header className="topbar">
        <button className="icon-btn" onClick={onBack} aria-label="Back">
          <ChevronLeft size={22} />
        </button>
        <div className="topbar-title">{title}</div>
        <div className="topbar-actions">
          <button
            className={`icon-btn ${savedName ? 'is-saved' : ''}`}
            onClick={() => (savedName ? (onUnsave(), setToast('Removed from saved')) : setSaving(true))}
            aria-label={savedName ? 'Remove from saved' : 'Save session'}
            aria-pressed={!!savedName}
          >
            <Bookmark size={19} fill={savedName ? 'currentColor' : 'none'} />
          </button>
          <button className="icon-btn" onClick={share} aria-label="Share session link">
            <Share2 size={19} />
          </button>
          <button className="icon-btn" onClick={onShuffle} aria-label="Shuffle whole session">
            <Shuffle size={19} />
          </button>
        </div>
      </header>

      <div className="shape">
        <p className="shape-facts">
          <span>{fmtDur(session.totalSecs)}</span>
          <span>{moveCount} moves</span>
          <span>{INTENSITY_LABEL[session.settings.intensity]}</span>
        </p>
        {/* The session's blocks to scale, coloured by move type. Tap one to jump to it. */}
        <div className="shape-strip">
          {groups.map((g, gi) => (
            <button
              key={gi}
              className="shape-seg"
              style={{ flexGrow: g.secs }}
              aria-label={`${BLOCK[g.block].label}${g.round ? ` round ${g.round}` : ''}, ${fmtDur(g.secs)}`}
              onClick={() => document.getElementById(`blk-${gi}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            >
              <TypeMix mix={g.mix} />
              <small>{(!g.round || g.round === 1) && (g.secs / session.totalSecs) * 340 >= BLOCK[g.block].short.length * 7.5 + 4 ? BLOCK[g.block].short : ''}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="timeline">
        {groups.map((g, gi) => {
          const B = BLOCK[g.block]
          const firstRound = !g.round || g.round === 1
          return (
            <section key={gi} id={`blk-${gi}`} className={`tl-group ${firstRound ? '' : 'repeat'}`}>
              <h3>
                <span className="tl-icon">
                  <B.icon size={14} />
                </span>
                {B.label}
                {g.round ? <span className="round">Round {g.round}</span> : null}
                <span className="tl-time">{fmtDur(g.secs)}</span>
              </h3>
              {!firstRound ? (
                <div className="tl-repeat">
                  <Repeat size={16} /> Repeat round 1 · {g.items.length} moves
                </div>
              ) : (
                <div className="tl-list">
                {g.items.map(({ step, sided }) => {
                  const c = CAT_META[step.move.cat]
                  const swappable = step.move.cat !== 'rest'
                  return (
                    <div key={step.key} className="tl-row" style={{ ['--c' as string]: c.color }}>
                      <button className="tl-main" onClick={() => setOpen({ move: step.move, block: step.block, swappable })}>
                        <span className="thumb">
                          <Cover id={step.move.id} tight />
                        </span>
                        <span className="tl-text">
                          <strong>
                            {step.move.name}
                            {prefs.fav.includes(step.move.id) && <span className="fav-dot" aria-label="favourite" />}
                          </strong>
                          <small>
                            <CatTag cat={step.move.cat} size={13} />
                            <span className="sep">·</span>
                            {stepLabel(step)}
                            {sided && (
                              <span className="side-badge">
                                <ArrowLeftRight size={11} /> each side
                              </span>
                            )}
                          </small>
                        </span>
                      </button>
                      {swappable && (
                        <button className="icon-btn ghost small" aria-label={`Swap ${step.move.name}`} onClick={() => swap(step.move.id, step.block)}>
                          <RefreshCw size={17} />
                        </button>
                      )}
                    </div>
                  )
                })}
                </div>
              )}
            </section>
          )
        })}
      </div>

      <div className="dock">
        <button className="cta" onClick={onStart}>
          <Play size={18} fill="currentColor" />
          Start
        </button>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}

      {saving && (
        <SaveSheet
          initial={title}
          onSave={(n) => {
            onSave(n)
            setToast('Saved to Home')
          }}
          onClose={() => setSaving(false)}
        />
      )}

      {open && (
        <MoveSheet
          move={open.move}
          prefs={prefs}
          onPrefs={onPrefs}
          onClose={() => setOpen(null)}
          onSwap={
            open.swappable
              ? () => {
                  swap(open.move.id, open.block)
                  setOpen(null)
                }
              : undefined
          }
        />
      )}
    </main>
  )
}
