import { useEffect, useState } from 'react'
import { DEFAULT_PREFS, DEFAULT_SETTINGS, Prefs, Settings } from './engine/generator'

function load<T>(key: string, fallback: T, migrate?: (raw: Partial<T>, v: T) => T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<T>
      const v = { ...fallback, ...parsed }
      return migrate ? migrate(parsed, v) : v
    }
  } catch {
    /* storage unavailable */
  }
  return fallback
}

function usePersisted<T>(key: string, fallback: T, migrate?: (raw: Partial<T>, v: T) => T) {
  const [v, setV] = useState<T>(() => load(key, fallback, migrate))
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(v))
    } catch {
      /* ignore */
    }
  }, [key, v])
  return [v, setV] as const
}

// Older saves had no default equipment: start from what was last ticked.
const migrateSettings = (raw: Partial<Settings>, v: Settings): Settings =>
  raw.gear ? v : { ...v, gear: { dumbbells: !!v.dumbbells, band: !!v.band } }

export const useSettings = () => usePersisted<Settings>('flow.settings.v1', DEFAULT_SETTINGS, migrateSettings)
export const usePrefs = () => usePersisted<Prefs>('flow.prefs.v1', DEFAULT_PREFS)

export function toggleIn(list: string[], id: string, on: boolean) {
  const s = new Set(list)
  if (on) s.add(id)
  else s.delete(id)
  return [...s]
}
