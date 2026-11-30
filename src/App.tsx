import { useEffect, useState } from 'react'
import { decodeSession, encodeSession, generate, Session, Settings } from './engine/generator'
import { THEME_BY_ID } from './engine/themes'
import { Home } from './screens/Home'
import { Preview } from './screens/Preview'
import { Player } from './screens/Player'
import { Done } from './screens/Done'
import { Library } from './screens/Library'
import { Build } from './screens/Build'
import { presetSettings, Preset } from './engine/presets'
import { setChimes } from './engine/cues'
import { usePrefs, useSettings } from './store'
import { useRecents, useSaved } from './recent'
import { UpdatePrompt } from './ui/UpdatePrompt'

type Screen = 'home' | 'build' | 'preview' | 'play' | 'done' | 'library'

const FOCUS_LABEL = { balanced: 'Balanced', strength: 'Strength', flow: 'Flow', calm: 'Calm' }

export function sessionTitle(s: Settings) {
  const theme = s.theme ? THEME_BY_ID[s.theme]?.label : null
  return `${theme ?? FOCUS_LABEL[s.focus]} · ${s.minutes} min`
}

/** A session shared as a link: #s=<code>. */
function fromHash(settings: Settings, prefs: Parameters<typeof decodeSession>[2]) {
  const m = /^#s=(.+)$/.exec(location.hash)
  if (!m) return null
  history.replaceState(null, '', location.pathname + location.search)
  return decodeSession(m[1], settings, prefs)
}

export function App() {
  const [settings, setSettings] = useSettings()
  const [prefs, setPrefs] = usePrefs()
  const { recents, addRecent, clearRecents } = useRecents()
  const { saved, save, remove } = useSaved()
  const [session, setSession] = useState<Session | null>(() => fromHash(settings, prefs))
  const [screen, setScreen] = useState<Screen>(() => (session ? 'preview' : 'home'))
  // Where Preview's back button goes: the builder or Home.
  const [previewFrom, setPreviewFrom] = useState<'home' | 'build'>('home')

  useEffect(() => {
    setChimes(settings.chimes)
  }, [settings.chimes])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [screen])

  // Android/desktop back button steps back through screens instead of leaving the app.
  useEffect(() => {
    if (screen !== 'home') history.pushState({ screen }, '')
    const onPop = () => setScreen((s) => (s === 'play' ? 'preview' : s === 'preview' ? previewFrom : 'home'))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [screen, previewFrom])

  // A shared link opened while the app is already running.
  useEffect(() => {
    const onHash = () => {
      const s = fromHash(settings, prefs)
      if (s) {
        setSession(s)
        setPreviewFrom('home')
        setScreen('preview')
      }
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [settings, prefs])

  const build = (s: Settings = settings) => {
    setSettings(s)
    setSession(generate(s, prefs))
    setPreviewFrom('build')
    setScreen('preview')
  }

  const quickStart = (p: Preset) => {
    setSession(generate(presetSettings(p, settings), prefs))
    setPreviewFrom('home')
    setScreen('preview')
  }

  const openCustom = () => {
    setSettings({ ...settings, theme: null, dumbbells: settings.gear.dumbbells, band: settings.gear.band })
    setScreen('build')
  }

  const openCode = (code: string) => {
    const s = decodeSession(code, settings, prefs)
    if (!s) return
    setSession(s)
    setPreviewFrom('home')
    setScreen('preview')
  }

  const code = session ? encodeSession(session) : ''
  const savedEntry = saved.find((x) => x.code === code)
  const saveProps = session && {
    savedName: savedEntry?.name ?? null,
    onSave: (name: string) =>
      save({ code, name, secs: session.totalSecs, moves: new Set(session.steps.map((x) => x.move.id)).size }),
    onUnsave: () => remove(code),
  }

  const start = () => {
    if (!session) return
    addRecent({
      code: encodeSession(session),
      label: sessionTitle(session.settings),
      secs: session.totalSecs,
      moves: new Set(session.steps.map((x) => x.move.id)).size,
    })
    setScreen('play')
  }

  const view = (() => {
    if (screen === 'preview' && session)
      return (
        <Preview
          session={session}
          prefs={prefs}
          title={sessionTitle(session.settings)}
          onPrefs={setPrefs}
          onChange={setSession}
          onShuffle={() => setSession(generate(session.settings, prefs))}
          onBack={() => setScreen(previewFrom)}
          onStart={start}
          {...saveProps!}
        />
      )
    if (screen === 'play' && session)
      return (
        <Player
          session={session}
          sound={settings.chimes}
          onSound={(v) => setSettings({ ...settings, chimes: v })}
          onExit={() => setScreen('preview')}
          onDone={() => setScreen('done')}
        />
      )
    if (screen === 'done' && session)
      return (
        <Done
          session={session}
          title={sessionTitle(session.settings)}
          onAgain={() => setScreen('play')}
          onNew={() => {
            setSession(generate(session.settings, prefs))
            setScreen('preview')
          }}
          onHome={() => setScreen('home')}
          {...saveProps!}
        />
      )
    if (screen === 'build')
      return (
        <Build
          settings={settings}
          onSettings={setSettings}
          onBack={() => setScreen('home')}
          onPreview={() => build()}
          onStart={() => {
            const s = generate(settings, prefs)
            setSession(s)
            setPreviewFrom('build')
            addRecent({
              code: encodeSession(s),
              label: sessionTitle(s.settings),
              secs: s.totalSecs,
              moves: new Set(s.steps.map((x) => x.move.id)).size,
            })
            setScreen('play')
          }}
        />
      )
    if (screen === 'library')
      return <Library prefs={prefs} onPrefs={setPrefs} onBack={() => setScreen('home')} />
    return (
      <Home
        settings={settings}
        prefs={prefs}
        recents={recents}
        saved={saved}
        onSettings={setSettings}
<<<<<<< HEAD
        onPrefs={setPrefs}
        onCustom={openCustom}
        onPreset={quickStart}
        onOpenCode={openCode}
        onClearRecents={clearRecents}
        onRemoveSaved={remove}
        onLibrary={() => setScreen('library')}
=======
        onBack={() => setScreen('home')}
        onPreview={() => build()}
        onStart={() => {
          const s = generate(settings, prefs)
          setSession(s)
          setPreviewFrom('build')
          addRecent({
            code: encodeSession(s),
            label: sessionTitle(s.settings),
            secs: s.totalSecs,
            moves: new Set(s.steps.map((x) => x.move.id)).size,
          })
          setScreen('play')
        }}
>>>>>>> f32d249caec4b29b16b9de26958118f68ee4f193
      />
    )
  })()

  return (
    <>
      {view}
      <UpdatePrompt hold={screen === 'play'} />
    </>
  )
}
