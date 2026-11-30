import { CAT_META, Category } from '../data/moves'
import { generate, Prefs, Session, Settings } from '../engine/generator'

/** Display order for move types in mix bars (roughly how a session runs). */
export const MIX_ORDER: Category[] = ['breath', 'warmup', 'strength', 'core', 'pilates', 'yoga', 'stretch', 'rest']

export type Mix = Partial<Record<Category, number>>

/** Seconds spent on each move type in a session. */
export function sessionMix(s: Pick<Session, 'steps'>): Mix {
  const mix: Mix = {}
  for (const st of s.steps) mix[st.move.cat] = (mix[st.move.cat] ?? 0) + st.secs
  return mix
}

/** Typical mix for some settings: averaged over a few fixed seeds, so it is stable. */
export function typicalMix(settings: Settings, prefs: Prefs): Mix {
  const mix: Mix = {}
  for (const seed of [11, 22, 33]) {
    const m = sessionMix(generate(settings, prefs, seed))
    for (const k of Object.keys(m) as Category[]) mix[k] = (mix[k] ?? 0) + m[k]!
  }
  return mix
}

/** A thin bar split by move type, sized by time. */
export function TypeMix({ mix, className }: { mix: Mix; className?: string }) {
  const cats = MIX_ORDER.filter((k) => (mix[k] ?? 0) > 0)
  return (
    <span className={`type-mix ${className ?? ''}`} aria-hidden>
      {cats.map((k) => (
        <i key={k} style={{ flexGrow: mix[k], background: CAT_META[k].color }} />
      ))}
    </span>
  )
}
