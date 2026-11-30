import { useEffect, useMemo, useState } from 'react'
import { Bookmark, ChevronRight, History, LayoutGrid, Scale, Settings2, SlidersHorizontal, Sparkles, Trash2, Waves, Zap, type LucideIcon } from 'lucide-react'
import { Prefs, Settings } from '../engine/generator'
import { PRESETS, Preset, presetSettings } from '../engine/presets'
import { TypeMix, typicalMix } from '../ui/TypeMix'
import { MOVES } from '../data/moves'
import { SettingsSheet } from './SettingsSheet'
import { THEME_ICONS } from './Build'
import { Logo } from '../ui/Logo'
import { Cover } from '../figure/Cover'
import { ago, Recent, Saved } from '../recent'
import { fmtDur } from './format'
import { Sheet } from '../ui/Sheet'

interface Props {
  settings: Settings
  prefs: Prefs
  recents: Recent[]
  saved: Saved[]
  onSettings: (s: Settings) => void
  onPrefs: (p: Prefs) => void
  onCustom: () => void
  onPreset: (p: Preset) => void
  onOpenCode: (code: string) => void
  onClearRecents: () => void
  onRemoveSaved: (code: string) => void
  onLibrary: () => void
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
}

const PRESET_ICON = { balanced: Scale, flow: Waves }
const LIB_PEEK = ['warrior-2', 'goblet-squat', 'side-plank', 'down-dog']

export function Home(p: Props) {
  const { settings, prefs, recents, saved } = p
  const [install, setInstall] = useState<BeforeInstallPromptEvent | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [confirm, setConfirm] = useState<Saved | null>(null)

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setInstall(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  // What each quick session typically holds, for the type-mix bars.
  const mixes = useMemo(
    () => Object.fromEntries(PRESETS.map((pr) => [pr.id, typicalMix(presetSettings(pr, settings), prefs)])),
    [settings, prefs],
  )

  const peek = LIB_PEEK.filter((id) => MOVES.some((m) => m.id === id))

  return (
    <main className="screen home home-v2">
      <header className="topbar">
        <Logo />
        <button className="icon-btn" onClick={() => setShowSettings(true)} aria-label="Settings">
          <Settings2 size={20} />
        </button>
      </header>

      {recents.length > 0 && (
        <section className="home-sec">
          <div className="sec-head">
            <SecTitle icon={History}>Recent</SecTitle>
            <button className="text-btn" onClick={p.onClearRecents}>Clear</button>
          </div>
          <div className="row-list">
            {recents.slice(0, 3).map((r) => (
              <button key={r.code} className="recent-row" onClick={() => p.onOpenCode(r.code)}>
                <span className="row-text">
                  <strong>{r.label}</strong>
                  <small>{ago(r.at)}{r.moves ? ` · ${r.moves} moves` : ''}</small>
                </span>
                <ChevronRight size={18} className="muted" />
              </button>
            ))}
          </div>
        </section>
      )}

      {saved.length > 0 && (
        <section className="home-sec">
          <div className="sec-head">
            <SecTitle icon={Bookmark}>Saved</SecTitle>
          </div>
          <div className="row-list">
            {saved.map((s) => (
              <div key={s.code} className="recent-row saved-row">
                <button className="saved-main" onClick={() => p.onOpenCode(s.code)}>
                  <span className="row-text">
                    <strong>{s.name}</strong>
                    <small>{fmtDur(s.secs)} · {s.moves} moves</small>
                  </span>
                </button>
                <button className="icon-btn ghost small" aria-label={`Remove ${s.name}`} onClick={() => setConfirm(s)}>
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="home-sec">
        <div className="sec-head">
          <SecTitle icon={Zap}>Quick session</SecTitle>
        </div>
        <div className="presets row-list">
          {PRESETS.map((pr) => {
            const Icon = (pr.theme && THEME_ICONS[pr.theme]) || PRESET_ICON[pr.id as keyof typeof PRESET_ICON] || Sparkles
            return (
              <button key={pr.id} className="preset" onClick={() => p.onPreset(pr)}>
                <span className="preset-icon"><Icon size={19} /></span>
                <span className="preset-text">
                  <strong>{pr.label}</strong>
                  <TypeMix mix={mixes[pr.id]} />
                </span>
                <small>{pr.minutes} min</small>
                <ChevronRight size={18} className="muted" />
              </button>
            )
          })}
        </div>
      </section>

      <section className="home-sec">
        <div className="sec-head">
          <SecTitle icon={LayoutGrid}>Move library</SecTitle>
        </div>
        <button className="lib-entry" onClick={p.onLibrary}>
          <span className="lib-peek" aria-hidden>
            {peek.map((id) => (
              <span key={id}><Cover id={id} tight /></span>
            ))}
          </span>
          <span className="row-text">
            <strong>Browse {MOVES.length} moves</strong>
            <small>{prefs.fav.length ? `${prefs.fav.length} favourites` : 'Preview, favourite or hide moves'}</small>
          </span>
          <ChevronRight size={18} className="muted" />
        </button>
      </section>

      <div className="dock">
        <button className="cta" onClick={p.onCustom}>
          <SlidersHorizontal size={18} />
          Build custom session
        </button>
      </div>

      {confirm && (
        <Sheet title="Delete saved session?" onClose={() => setConfirm(null)} className="confirm-sheet">
          <p className="confirm-text">“{confirm.name}” will be removed from Saved.</p>
          <div className="confirm-actions">
            <button className="ghost-btn" onClick={() => setConfirm(null)}>Cancel</button>
            <button
              className="danger-btn"
              onClick={() => {
                p.onRemoveSaved(confirm.code)
                setConfirm(null)
              }}
            >
              <Trash2 size={17} /> Delete
            </button>
          </div>
        </Sheet>
      )}

      {showSettings && (
        <SettingsSheet
          settings={settings}
          prefs={prefs}
          onSettings={p.onSettings}
          onPrefs={p.onPrefs}
          onInstall={
            install
              ? async () => {
                  await install.prompt()
                  setInstall(null)
                }
              : null
          }
          onClose={() => setShowSettings(false)}
        />
      )}
    </main>
  )
}

function SecTitle({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <h2 className="sec-title">
      <Icon size={18} />
      {children}
    </h2>
  )
}
