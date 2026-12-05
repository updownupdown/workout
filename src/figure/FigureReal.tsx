import { MutableRefObject, ReactNode, useLayoutEffect, useRef, useState } from 'react'
import type { Anim } from './anim'
import { RealScene } from './real/scene'

/**
 * Realistic 3D person (see figure/real/), driven by the move's pose data.
 * Shows `fallback` (normally the move's pre-rendered cover) until the model has
 * loaded, or for good if WebGL is unavailable.
 */
interface Props {
  anim: Anim
  tempo: number
  /** Move time in seconds. Leave out to let the figure run on its own clock. */
  t?: number
  flip?: boolean
  paused?: boolean
  quality?: 'high' | 'lite'
  /** Allow dragging to orbit the camera (off where the page needs to scroll). */
  orbit?: boolean
  /** Optional ref to drive setTime() imperatively without React re-renders. */
  sceneRef?: MutableRefObject<RealScene | null>
  className?: string
  fallback?: ReactNode
}

export default function FigureReal({ anim, t, tempo, flip, paused = false, quality = 'high', orbit = true, sceneRef, className, fallback }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<RealScene | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const auto = t === undefined && !sceneRef

  useLayoutEffect(() => {
    let s: RealScene
    try {
      s = new RealScene(host.current!, { autoTime: auto, orbit, quality })
    } catch {
      setState('failed')
      return
    }
    s.onReady = () => setState('ready')
    scene.current = s
    if (sceneRef) sceneRef.current = s
    s.setMove(anim, tempo, flip)
    s.setPaused(paused)
    s.setQuality(quality)
    if (t !== undefined) s.setTime(t)
    s.setCharacter('ava').catch(() => setState('failed'))
    return () => {
      s.dispose()
      scene.current = null
      if (sceneRef) sceneRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useLayoutEffect(() => {
    const s = scene.current
    if (!s) return
    s.setMove(anim, tempo, flip)
    s.setPaused(paused)
    s.setQuality(quality)
    if (t !== undefined) s.setTime(t)
  }, [anim, tempo, flip, paused, quality, t])

  return (
    <>
      {state !== 'ready' && fallback}
      <div
        ref={host}
        className={`figure-real ${orbit ? '' : 'no-orbit'} ${className ?? ''}`}
        style={{ visibility: state === 'ready' ? 'visible' : 'hidden' }}
      />
    </>
  )
}
