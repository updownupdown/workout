import { useEffect, useState } from 'react'
import { ArrowRight, Bookmark, ChevronRight, RotateCcw, Scale, Settings2, SlidersHorizontal, Sparkles, Trash2, Waves } from 'lucide-react'
import { Prefs, Settings } from '../engine/generator'
import { PRESETS, Preset } from '../engine/presets'
import { MOVES } from '../data/moves'
import { SettingsSheet } from './SettingsSheet'
import { THEME_ICONS } from './Build'
import { Logo } from '../ui/Logo'
import { Cover } from '../figure/Cover'
import { ago, Recent, Saved } from '../recent'
import { fmtDur } from './format'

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

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setInstall(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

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
            <h2>Recent</h2>
            <button className="text-btn" onClick={p.onClearRecents}>Clear</button>
          </div>
          <div className="row-list">
            {recents.slice(0, 3).map((r) => (
              <button key={r.code} className="recent-row" onClick={() => p.onOpenCode(r.code)}>
                <span className="row-icon"><RotateCcw size={17} /></span>
                <span className="row-text">
                  <strong>{r.label}</strong>
                  <small>{fmtDur(r.secs)} · {ago(r.at)}</small>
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
            <h2>Saved</h2>
          </div>
          <div className="row-list">
            {saved.map((s) => (
              <div key={s.code} className="recent-row saved-row">
                <button className="saved-main" onClick={() => p.onOpenCode(s.code)}>
                  <span className="row-icon saved"><Bookmark size={17} fill="currentColor" /></span>
                  <span className="row-text">
                    <strong>{s.name}</strong>
                    <small>{fmtDur(s.secs)} · {s.moves} moves</small>
                  </span>
                </button>
                <button className="icon-btn ghost small" aria-label={`Remove ${s.name}`} onClick={() => p.onRemoveSaved(s.code)}>
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="home-sec">
        <div className="sec-head">
          <h2>Build session</h2>
        </div>
        <div className="presets" role="list" aria-label="Quick start">
          {PRESETS.map((pr) => {
            const Icon = (pr.theme && THEME_ICONS[pr.theme]) || PRESET_ICON[pr.id as keyof typeof PRESET_ICON] || Sparkles
            return (
              <button key={pr.id} role="listitem" className="preset" onClick={() => p.onPreset(pr)}>
                <span className="preset-icon"><Icon size={20} /></span>
                <strong>{pr.label}</strong>
                <small>{pr.minutes} min</small>
              </button>
            )
          })}
        </div>
        <button className="cta" onClick={p.onCustom}>
          <SlidersHorizontal size={18} />
          Build custom session
          <ArrowRight size={20} className="cta-arrow" />
        </button>
      </section>

      <section className="home-sec">
        <div className="sec-head">
          <h2>Move library</h2>
        </div>
        <button className="lib-entry" onClick={p.onLibrary}>
          <span className="lib-peek" aria-hidden>
            {peek.map((id) => (
              <span key={id}><Cover id={id} /></span>
            ))}
          </span>
          <span className="row-text">
            <strong>Browse {MOVES.length} moves</strong>
            <small>{prefs.fav.length ? `${prefs.fav.length} favourites` : 'Preview, favourite or hide moves'}</small>
          </span>
          <ChevronRight size={18} className="muted" />
        </button>
      </section>

      {showSettings && (
        <SettingsSheet
          settings={settings}
          prefs={prefs}
          onSettings={p.onSettings}
          onPrefs={p.onPrefs}
          onLibrary={p.onLibrary}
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
