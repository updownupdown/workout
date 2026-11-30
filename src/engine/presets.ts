import { DEFAULT_SETTINGS, Settings } from './generator'
import { THEME_BY_ID } from './themes'

export interface Preset {
  id: string
  label: string
  minutes: number
  /** A theme from themes.ts, or plain focus settings. */
  theme?: string
  set?: Partial<Settings>
}

/** One-tap sessions on Home. */
export const PRESETS: Preset[] = [
  { id: 'balanced', label: 'Balanced', minutes: 20, set: { focus: 'balanced' } },
  { id: 'wake', label: 'Wake-up', minutes: 10, theme: 'wake' },
  { id: 'core', label: 'Core burner', minutes: 15, theme: 'core' },
  { id: 'strength', label: 'Full strength', minutes: 30, theme: 'strength' },
  { id: 'flow', label: 'Yoga flow', minutes: 30, set: { focus: 'flow' } },
  { id: 'hips', label: 'Hip opener', minutes: 20, theme: 'hips' },
  { id: 'desk', label: 'Desk reset', minutes: 10, theme: 'desk' },
  { id: 'post-run', label: 'Post-run', minutes: 15, theme: 'post-run' },
  { id: 'back', label: 'Back care', minutes: 15, theme: 'back' },
  { id: 'band', label: 'Band workout', minutes: 20, theme: 'band' },
  { id: 'wind', label: 'Wind down', minutes: 15, theme: 'wind' },
]

/** Session settings for a preset, using the user's own equipment and timing. */
export function presetSettings(p: Preset, base: Settings): Settings {
  const theme = p.theme ? THEME_BY_ID[p.theme] : null
  const s: Settings = {
    ...base,
    focus: DEFAULT_SETTINGS.focus,
    target: DEFAULT_SETTINGS.target,
    intensity: DEFAULT_SETTINGS.intensity,
    ...theme?.set,
    ...p.set,
    theme: theme ? theme.id : null,
    minutes: p.minutes,
  }
  s.dumbbells = base.gear.dumbbells
  s.band = base.gear.band || !!theme?.set.band
  return s
}
