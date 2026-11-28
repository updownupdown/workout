import { Cable, ListChecks, Play, ChevronLeft, Clock, Dumbbell, Flame, Flower2, Footprints, Gauge, Leaf, Monitor, Moon, PersonStanding, Scale, Shield, Sparkles, Sunrise, Target as TargetIcon, Waves, X, type LucideIcon } from 'lucide-react'
import { FocusMode, Intensity, Settings, Target } from '../engine/generator'
import { THEMES, THEME_BY_ID } from '../engine/themes'
import { Field } from '../ui/Pills'
import { Checks, Segmented, Tiles } from '../ui/Choice'

interface Props {
  settings: Settings
  onSettings: (s: Settings) => void
  onBack: () => void
  onPreview: () => void
  onStart: () => void
}

const MINUTES = [10, 15, 20, 30, 45]
const FOCI: { id: FocusMode; label: string; icon: LucideIcon }[] = [
  { id: 'balanced', label: 'Balanced', icon: Scale },
  { id: 'strength', label: 'Strength', icon: Dumbbell },
  { id: 'flow', label: 'Flow', icon: Waves },
  { id: 'calm', label: 'Calm', icon: Leaf },
]
const TARGETS: { id: Target; label: string; name: string }[] = [
  { id: 'any', label: 'Whole', name: 'Whole body' },
  { id: 'upper', label: 'Upper', name: 'Upper body' },
  { id: 'lower', label: 'Lower', name: 'Lower body' },
  { id: 'core', label: 'Core', name: 'Core' },
  { id: 'spine', label: 'Back', name: 'Back' },
]
const INTENSITIES: { id: Intensity; label: string }[] = [
  { id: 'gentle', label: 'Gentle' },
  { id: 'steady', label: 'Steady' },
  { id: 'strong', label: 'Strong' },
]
export const THEME_ICONS: Record<string, LucideIcon> = {
  hips: Flower2, back: Shield, 'post-run': Footprints, wake: Sunrise, desk: Monitor,
  core: Flame, strength: Dumbbell, band: Cable, wind: Moon,
}

/** The custom session builder. */
export function Build({ settings, onSettings, onBack, onPreview, onStart }: Props) {
  const set = (p: Partial<Settings>) => onSettings({ ...settings, ...p })
  const pickTheme = (id: string) => {
    if (id === '' || settings.theme === id) return set({ theme: null })
    set({ ...THEME_BY_ID[id].set, theme: id })
  }

  return (
    <main className="screen home build-screen">
      <header className="topbar">
        <button className="icon-btn" onClick={onBack} aria-label="Back">
          <ChevronLeft size={22} />
        </button>
        <div className="topbar-title">Build session</div>
        <span className="icon-spacer" />
      </header>

      <div className="build">
        <Field
          label="Theme"
          icon={Sparkles}
          aside={
            settings.theme && (
              <button className="clear-btn" onClick={() => set({ theme: null })}>
                <X size={14} />
                Clear
              </button>
            )
          }
        >
          <Tiles
            label="Theme"
            options={THEMES.map((t) => ({ id: t.id, label: t.label, icon: THEME_ICONS[t.id] ?? Sparkles }))}
            value={settings.theme ?? null}
            onPick={pickTheme}
          />
        </Field>

        <Field label="Duration" icon={Clock}>
          <Segmented
            label="Duration"
            className="duration"
            options={MINUTES.map((m) => ({
              id: m,
              name: `${m} minutes`,
              label: (
                <>
                  <span className="seg-num">{m}</span>
                  <span className="seg-unit">min</span>
                </>
              ),
            }))}
            value={settings.minutes}
            onPick={(m) => set({ minutes: m })}
          />
        </Field>

        <Field label="Focus" icon={TargetIcon}>
          <Segmented label="Focus" stacked options={FOCI} value={settings.focus} onPick={(f) => set({ focus: f })} />
        </Field>

        <Field label="Target" icon={PersonStanding}>
          <Segmented label="Target" options={TARGETS} value={settings.target ?? 'any'} onPick={(t) => set({ target: t })} />
        </Field>

        <Field label="Intensity" icon={Gauge}>
          <Segmented label="Intensity" options={INTENSITIES} value={settings.intensity} onPick={(i) => set({ intensity: i })} />
        </Field>

        <Field label="Equipment" icon={Dumbbell}>
          <Checks
            label="Equipment"
            options={[
              { id: 'dumbbells' as const, label: 'Dumbbells', icon: Dumbbell },
              { id: 'band' as const, label: 'Elastic band', icon: Cable },
            ]}
            isOn={(e) => settings[e]}
            onToggle={(e) => set({ [e]: !settings[e] })}
          />
        </Field>
      </div>

      <div className="dock dock-pair">
        <button className="ghost-btn" onClick={onPreview}>
          <ListChecks size={18} /> Preview moves
        </button>
        <button className="cta" onClick={onStart}>
          <Play size={17} fill="currentColor" /> Start now
        </button>
      </div>
    </main>
  )
}
