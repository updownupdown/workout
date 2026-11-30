import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { RefreshCw, X } from 'lucide-react'

// An installed PWA can stay open for days, so look for a new version on an interval
// and whenever the app comes back to the foreground.
const CHECK_EVERY_MS = 30 * 60 * 1000

/** Small pill shown when a new version of Flow has been downloaded. Held back during a workout. */
export function UpdatePrompt({ hold }: { hold: boolean }) {
  const [dismissed, setDismissed] = useState(false)
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(url, reg) {
      if (!reg) return
      const check = async () => {
        if (reg.installing || !navigator.onLine) return
        // Skip the check if the SW script itself can't be reached (offline, captive portal).
        const res = await fetch(url, { cache: 'no-store', headers: { 'cache-control': 'no-cache' } }).catch(() => null)
        if (res?.status === 200) await reg.update().catch(() => {})
      }
      setInterval(check, CHECK_EVERY_MS)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
    },
  })

  // A newer version arriving after a dismissal asks again.
  useEffect(() => {
    if (needRefresh) setDismissed(false)
  }, [needRefresh])

  if (!needRefresh || dismissed || hold) return null
  return (
    <div className="update-pill" role="status">
      <span className="update-dot" aria-hidden />
      <span>New version ready</span>
      <button className="update-reload" onClick={() => updateServiceWorker(true)}>
        <RefreshCw size={15} strokeWidth={2.2} aria-hidden />
        Reload
      </button>
      <button className="update-x" aria-label="Later" onClick={() => setDismissed(true)}>
        <X size={16} strokeWidth={2.2} />
      </button>
    </div>
  )
}
