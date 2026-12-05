import { BatteryCharging, Bell, Cable, ChevronRight, Download, Dumbbell, EyeOff, Heart, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Prefs, READY_CHOICES, Settings } from '../engine/generator'
import { Sheet } from '../ui/Sheet'
import { Checks, Segmented } from '../ui/Choice'

interface Props {
  settings: Settings
  prefs: Prefs
  onSettings: (s: Settings) => void
  onPrefs: (p: Prefs) => void
  onInstall: (() => void) | null
  onClose: () => void
}

export function SettingsSheet({ settings, prefs, onSettings, onPrefs, onInstall, onClose }: Props) {
  const set = (p: Partial<Settings>) => onSettings({ ...settings, ...p })
  const lite = settings.quality === 'lite'

  return (
    <Sheet title="Settings" onClose={onClose} className="sheet-lg">
      <div className="settings-v2">
        <Section title="Session">
          <Row icon={Bell} title="Chimes" sub="Count-in ticks and transitions">
            <button className={`switch-btn`} role="switch" aria-checked={settings.chimes} aria-label="Chimes" onClick={() => set({ chimes: !settings.chimes })}>
              <i className={`switch ${settings.chimes ? 'on' : ''}`} />
            </button>
          </Row>
          <Row icon={BatteryCharging} title="Battery saver" sub="Lighter 3D rendering for older devices">
            <button className={`switch-btn`} role="switch" aria-checked={lite} aria-label="Battery saver" onClick={() => set({ quality: lite ? 'high' : 'lite' })}>
              <i className={`switch ${lite ? 'on' : ''}`} />
            </button>
          </Row>
          <div className="set-block">
            <span className="set-label">Get-ready time</span>
            <Segmented
              label="Get-ready time"
              options={READY_CHOICES.map((s) => ({ id: s, label: `${s} s` }))}
              value={settings.readySecs}
              onPick={(s) => set({ readySecs: s })}
            />
          </div>
        </Section>

        <Section title="Equipment">
          <div className="set-block first">
            <span className="set-label">Equipment I have</span>
            <Checks
              label="Default equipment"
              options={[
                { id: 'dumbbells' as const, label: 'Dumbbells', icon: Dumbbell },
                { id: 'band' as const, label: 'Elastic band', icon: Cable },
              ]}
              isOn={(e) => settings.gear[e]}
              onToggle={(e) => {
                const on = !settings.gear[e]
                set({ gear: { ...settings.gear, [e]: on }, [e]: on })
              }}
            />
          </div>
        </Section>

        <Section title="Moves">
          <Row
            icon={Heart}
            title="Favourites"
            sub={prefs.fav.length ? `${prefs.fav.length} moves show up more often` : 'Heart moves in the library'}
          >
            {prefs.fav.length > 0 && (
              <button className="text-btn" onClick={() => onPrefs({ ...prefs, fav: [] })}>Clear</button>
            )}
          </Row>
          <Row icon={EyeOff} title="Hidden moves" sub={prefs.hidden.length ? `${prefs.hidden.length} never suggested` : 'None hidden'}>
            {prefs.hidden.length > 0 && (
              <button className="text-btn" onClick={() => onPrefs({ ...prefs, hidden: [] })}>Restore</button>
            )}
          </Row>
        </Section>

        {onInstall && (
          <Section title="App">
            <button className="set-row link" onClick={onInstall}>
              <RowBody icon={Download} title="Install app" sub="Add Flow to this device" />
              <ChevronRight size={18} className="muted" />
            </button>
          </Section>
        )}
      </div>
    </Sheet>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="set-section">
      <h3>{title}</h3>
      <div className="set-card">{children}</div>
    </section>
  )
}

function RowBody({ icon: Icon, title, sub }: { icon: LucideIcon; title: string; sub: string }) {
  return (
    <>
      <span className="row-icon">
        <Icon size={18} />
      </span>
      <span className="row-text">
        <strong>{title}</strong>
        <small>{sub}</small>
      </span>
    </>
  )
}

function Row({ icon, title, sub, children }: { icon: LucideIcon; title: string; sub: string; children?: ReactNode }) {
  return (
    <div className="set-row">
      <RowBody icon={icon} title={title} sub={sub} />
      {children}
    </div>
  )
}
