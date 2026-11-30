import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import { Pause, Play, SkipBack, SkipForward, Volume2, VolumeX, X, ArrowLeftRight } from 'lucide-react'
import { breathCycleSecs, readyOf, Session } from '../engine/generator'
import { CAT_ICON } from '../ui/icons'
import { Cover } from '../figure/Cover'
import { BreathPhase, CAT_META } from '../data/moves'
import { chime, keepAwake, unlockAudio } from '../engine/cues'

const FigureReal = lazy(() => import('../figure/FigureReal'))
import { fmtClock } from './format'

interface Props {
  session: Session
  sound: boolean
  onSound: (v: boolean) => void
  onExit: () => void
  onDone: () => void
}

type Phase = 'ready' | 'work'

interface Clock {
  i: number
  phase: Phase
  t: number
  paused: boolean
  fired: Set<string>
}

/** Breath level 0..1 and current phase at time t. */
export function breathAt(pattern: BreathPhase[], t: number) {
  const cycle = pattern.reduce((s, p) => s + p.secs, 0)
  const totalIn = pattern.filter((p) => p.kind === 'in').reduce((s, p) => s + p.secs, 0)
  let tc = ((t % cycle) + cycle) % cycle
  let level = 0
  for (let k = 0; k < pattern.length; k++) {
    const p = pattern[k]
    const f = Math.min(1, tc / p.secs)
    const easeF = 0.5 - Math.cos(f * Math.PI) / 2
    if (tc <= p.secs) {
      if (p.kind === 'in') level = level + (p.secs / totalIn) * easeF
      if (p.kind === 'out') level = level * (1 - easeF)
      return { level: Math.min(1, level), phase: p, index: k, remaining: p.secs - tc, cycle: Math.floor(t / cycle) }
    }
    if (p.kind === 'in') level += p.secs / totalIn
    if (p.kind === 'out') level = 0
    tc -= p.secs
  }
  return { level: 0, phase: pattern[0], index: 0, remaining: 0, cycle: 0 }
}

const PHASE_WORD = { in: 'Breathe in', hold: 'Hold', out: 'Breathe out' }

export function Player({ session, sound, onSound, onExit, onDone }: Props) {
  const steps = session.steps
  const TRANSITION = readyOf(session.settings)
  const blocks = useMemo(() => {
    const out: { from: number; to: number; secs: number; start: number }[] = []
    let at = 0
    steps.forEach((s, k) => {
      const last = out[out.length - 1]
      if (!last || steps[k - 1].block !== s.block || steps[k - 1].round !== s.round) out.push({ from: k, to: k + 1, secs: 0, start: at })
      const b = out[out.length - 1]
      b.to = k + 1
      b.secs += s.secs + TRANSITION
      at += s.secs + TRANSITION
    })
    return out
  }, [steps, TRANSITION])
  const clock = useRef<Clock>({ i: 0, phase: 'ready', t: 0, paused: false, fired: new Set() })
  const [, render] = useReducer((x: number) => x + 1, 0)

  const once = (key: string, fn: () => void) => {
    const c = clock.current
    if (c.fired.has(key)) return
    c.fired.add(key)
    fn()
  }

  const goto = useCallback(
    (i: number) => {
      const c = clock.current
      if (i >= steps.length) {
        chime('done')
        onDone()
        return
      }
      c.i = Math.max(0, i)
      c.phase = 'ready'
      c.t = 0
      c.fired = new Set()
      render()
    },
    [steps.length, onDone],
  )

  // Main loop
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const c = clock.current
      if (!c.paused) {
        c.t += dt
        const st = steps[c.i]
        const m = st.move
        if (c.phase === 'ready') {
          for (const n of [3, 2, 1]) if (c.t >= TRANSITION - n) once(`rt${n}`, () => chime('tick'))
          if (c.t >= TRANSITION) {
            c.phase = 'work'
            c.t = 0
            chime('go')
          }
        } else {
          if (m.kind === 'breath' && m.pattern) {
            const b = breathAt(m.pattern, c.t)
            once(`b${b.cycle}-${b.index}`, () => chime('soft'))
          }
          if (m.kind !== 'reps') {
            for (const n of [3, 2, 1]) if (c.t >= st.secs - n) once(`wt${n}`, () => chime('tick'))
          }
          if (c.t >= st.secs) {
            goto(c.i + 1)
            raf = requestAnimationFrame(tick)
            return
          }
        }
        render()
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, goto, TRANSITION])

  // Wake lock, pause when hidden, keyboard shortcuts
  useEffect(() => {
    unlockAudio()
    void keepAwake(true)
    const onVis = () => {
      if (document.hidden) {
        clock.current.paused = true
        render()
      } else void keepAwake(true)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        e.preventDefault()
        togglePause()
      } else if (e.key === 'ArrowRight') goto(clock.current.i + 1)
      else if (e.key === 'ArrowLeft') back()
      else if (e.key === 'Escape') onExit()
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('keydown', onKey)
    return () => {
      void keepAwake(false)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Dragging to orbit a 3D figure must not count as a tap-to-pause.
  const down = useRef<{ x: number; y: number } | null>(null)
  const onStageClick = (e: React.MouseEvent) => {
    const d = down.current
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return
    togglePause()
  }
  const togglePause = () => {
    unlockAudio()
    clock.current.paused = !clock.current.paused
    render()
  }
  const back = () => {
    const c = clock.current
    if (c.phase === 'work' && c.t > 3) {
      c.phase = 'ready'
      c.t = TRANSITION - 3
      c.fired = new Set(['ann'])
      render()
    } else goto(c.i - 1)
  }

  const c = clock.current
  const st = steps[c.i]
  const m = st.move
  const meta = CAT_META[m.cat]
  const CatIcon = CAT_ICON[m.cat]
  const next = steps[c.i + 1]

  // Figure time. During get-ready the figure already shows the move as a
  // preview, timed so it flows straight on when the step starts.
  let figT = 0
  let breath: ReturnType<typeof breathAt> | null = null
  if (m.kind === 'breath' && m.pattern) {
    if (c.phase === 'work') {
      breath = breathAt(m.pattern, c.t)
      figT = breath.level
    } else figT = breathAt(m.pattern, c.t).level
  } else if (m.anim.mode === 'hold') {
    // flow into the pose a little before "go", then hold it
    const into = Math.min(m.tempo, Math.max(1, TRANSITION - 0.8))
    figT = c.phase === 'ready' ? (Math.min(c.t, into) / into) * m.tempo : m.tempo + c.t
  } else {
    // reps line up so the first rep starts exactly on "go"
    figT = c.phase === 'ready' ? c.t - TRANSITION : c.t
  }

  // Session bar: one segment per block (arrive, warm-up, main set...), sized by time.
  const blockBar = blocks.map((b) => ({ ...b, isCur: c.i >= b.from && c.i < b.to, isDone: c.i >= b.to }))
  const workLeft = st.secs - (c.phase === 'work' ? c.t : 0)
  const elapsedBefore = steps.slice(0, c.i).reduce((s, x) => s + x.secs + TRANSITION, 0)
  const done = elapsedBefore + (c.phase === 'work' ? TRANSITION + c.t : c.t)
  const remaining = session.totalSecs - done
  const rep = m.kind === 'reps' && st.reps ? Math.min(st.reps, Math.floor((c.phase === 'work' ? c.t : 0) / m.tempo) + 1) : 0
  const readyLeft = Math.max(1, Math.ceil(TRANSITION - c.t))
  const count = m.kind === 'reps' ? st.reps ?? 1 : m.kind === 'breath' ? Math.round(st.secs / breathCycleSecs(m)) : 1
  // What this step asks for, shown large during get-ready.
  const target =
    m.kind === 'reps' ? `${st.reps} reps` : m.kind === 'breath' ? `${count} breaths` : st.secs >= 60 ? `${fmtClock(st.secs)} hold` : `${st.secs} s hold`

  return (
    <main
      className={`player phase-${c.phase} ${c.paused ? 'paused' : ''}`}
      style={{ ['--c' as string]: meta.color }}
    >
      <section
        className="stage"
        onPointerDown={(e) => (down.current = { x: e.clientX, y: e.clientY })}
        onClick={onStageClick}
      >
        {(() => {
          const tempo = m.kind === 'breath' ? 2 : m.tempo
          const flat = <Cover id={m.id} flip={st.side === 'left'} eager className="stage-fig stage-cover" />
          return (
            <Suspense fallback={flat}>
              <FigureReal
                anim={m.anim}
                t={figT}
                tempo={tempo}
                flip={st.side === 'left'}
                className="stage-fig stage-3d"
                fallback={flat}
              />
            </Suspense>
          )
        })()}
        {c.phase === 'ready' && <div className="ready" />}
        {m.kind === 'breath' && (
          <div
            className={`orb ${breath?.phase.kind ?? ''}`}
            style={{ transform: `translate(-50%, -50%) scale(${0.55 + (breath?.level ?? 0) * 0.45})` }}
          />
        )}
        {c.paused && (
          <div className="paused-badge">
            <span>
              <Play size={30} fill="currentColor" />
            </span>
            Paused · tap to resume
          </div>
        )}
      </section>

      <div className="p-top">
        <div className="p-inner">
          <header className="player-top">
            <button className="icon-btn ghost" onClick={onExit} aria-label="End session">
              <X size={22} />
            </button>
            <div className="segments" aria-hidden>
              {blockBar.map((b, k) => (
                <span key={k} style={{ flexGrow: b.secs }} className={b.isCur ? 'cur' : b.isDone ? 'done' : ''}>
                  <i style={{ transform: `scaleX(${b.isDone ? 1 : b.isCur ? Math.min(1, Math.max(0, (done - b.start) / b.secs)) : 0})` }} />
                </span>
              ))}
            </div>
            <span className="remaining">{fmtClock(Math.max(0, remaining))} left</span>
            <button className="icon-btn ghost" onClick={() => onSound(!sound)} aria-label={sound ? 'Mute chimes' : 'Unmute chimes'}>
              {sound ? <Volume2 size={20} /> : <VolumeX size={20} />}
            </button>
          </header>
          <div className="p-title">
            <span className="cat-tag" style={{ ['--c' as string]: meta.color }}>
              <CatIcon size={15} strokeWidth={2.3} /> {meta.label}
              {st.round ? <span className="cat-extra">Round {st.round}</span> : null}
            </span>
            <div className="p-name-row">
              <h1 className="move-name">{m.name}</h1>
              {st.side && (
                <span className="side-chip">
                  <ArrowLeftRight size={13} /> {st.side === 'right' ? 'Right' : 'Left'}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="p-bottom">
        <div className="p-inner">
          {breath && (
            <p className="cue" key={breath.phase.kind + breath.index}>
              {PHASE_WORD[breath.phase.kind]} · {Math.ceil(breath.remaining)}
            </p>
          )}
          <div className="p-time-row">
            {c.phase === 'ready' ? (
              <div className="ready-panel" aria-live="polite" aria-label={`Starting in ${readyLeft}. ${target}`}>
                <span className="ready-ring" style={{ ['--p' as string]: Math.max(0, 1 - c.t / TRANSITION) }}>
                  <b>{readyLeft}</b>
                </span>
                <span className="ready-text">
                  <small>Get ready</small>
                  <strong>{target}</strong>
                </span>
              </div>
            ) : (
              <div className="meter-val">
                {m.kind === 'reps' ? (
                  <>
                    <b>{Math.max(1, rep)}</b>
                    <small>of {st.reps}</small>
                  </>
                ) : m.kind === 'breath' ? (
                  <>
                    <b>{Math.min(count, (breath?.cycle ?? 0) + 1)}</b>
                    <small>of {count}</small>
                  </>
                ) : (
                  <>
                    <b>{fmtClock(workLeft)}</b>
                    <small>hold</small>
                  </>
                )}
              </div>
            )}
            {next && c.phase === 'work' && (
              <span className="p-next">
                <span className="p-next-text">
                  <b>Next</b>
                  <span className="p-next-name">
                    {next.move.name}
                    {next.side ? ` · ${next.side}` : ''}
                  </span>
                </span>
                <span className="p-next-thumb">
                  <Cover id={next.move.id} tight flip={next.side === 'left'} />
                </span>
              </span>
            )}
          </div>
          <div className="controls">
            <button className="ctrl" onClick={back} aria-label="Previous">
              <SkipBack size={19} fill="currentColor" />
            </button>
            <button className={`play ${c.paused ? 'is-paused' : ''}`} onClick={togglePause} aria-label={c.paused ? 'Resume' : 'Pause'}>
              {c.paused ? <Play size={22} fill="currentColor" /> : <Pause size={22} fill="currentColor" />}
            </button>
            <button className="ctrl" onClick={() => goto(c.i + 1)} aria-label="Skip">
              <SkipForward size={19} fill="currentColor" />
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}
