import { useEffect, useState } from 'react'

export interface Recent {
  code: string
  label: string
  secs: number
  /** Distinct moves (older entries may not have it). */
  moves?: number
  at: number
}

const KEY = 'flow.recent.v1'

function read(): Recent[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Recent[]
  } catch {
    return []
  }
}

/** Locally remembered sessions, newest first (no health data, just the plan). */
export function useRecents() {
  const [list, setList] = useState<Recent[]>(read)
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(list))
    } catch {
      /* ignore */
    }
  }, [list])
  const add = (r: Omit<Recent, 'at'>) =>
    setList((l) => [{ ...r, at: Date.now() }, ...l.filter((x) => x.code !== r.code)].slice(0, 6))
  const clear = () => setList([])
  return { recents: list, addRecent: add, clearRecents: clear }
}

export interface Saved {
  id: string
  code: string
  name: string
  secs: number
  moves: number
  at: number
}

const SAVED_KEY = 'flow.saved.v1'

/** Sessions the user chose to keep, newest first. */
export function useSaved() {
  const [list, setList] = useState<Saved[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as Saved[]
    } catch {
      return []
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(list))
    } catch {
      /* ignore */
    }
  }, [list])
  const save = (s: Omit<Saved, 'id' | 'at'>) =>
    setList((l) => [{ ...s, id: Date.now().toString(36), at: Date.now() }, ...l.filter((x) => x.code !== s.code)])
  const remove = (code: string) => setList((l) => l.filter((x) => x.code !== code))
  const rename = (code: string, name: string) => setList((l) => l.map((x) => (x.code === code ? { ...x, name } : x)))
  return { saved: list, save, remove, rename }
}

export function shareUrl(code: string) {
  return `${location.origin}${import.meta.env.BASE_URL}#s=${encodeURIComponent(code)}`
}

export async function shareSession(code: string, title: string): Promise<'shared' | 'copied' | 'failed'> {
  const url = shareUrl(code)
  try {
    if (navigator.share) {
      await navigator.share({ title, url })
      return 'shared'
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'failed'
  }
  try {
    await navigator.clipboard.writeText(url)
    return 'copied'
  } catch {
    return 'failed'
  }
}

export function ago(at: number) {
  const d = Math.floor((Date.now() - at) / 86400000)
  if (d <= 0) return 'Today'
  if (d === 1) return 'Yesterday'
  if (d < 7) return `${d} days ago`
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
