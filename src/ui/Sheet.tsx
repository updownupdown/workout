import { ReactNode, useEffect } from 'react'
import { X } from 'lucide-react'

/** Lock page scroll while any sheet is open (sheets can stack). */
let locks = 0
function lockScroll() {
  if (locks++ === 0) {
    const y = window.scrollY
    const b = document.body.style
    b.position = 'fixed'
    b.top = `-${y}px`
    b.left = '0'
    b.right = '0'
    b.overflow = 'hidden'
    document.body.dataset.lockY = String(y)
  }
  return () => {
    if (--locks > 0) return
    const y = Number(document.body.dataset.lockY ?? 0)
    const b = document.body.style
    b.position = b.top = b.left = b.right = b.overflow = ''
    window.scrollTo(0, y)
  }
}

export function Sheet({
  onClose, children, title, className = '',
}: { onClose: () => void; children: ReactNode; title?: string; className?: string }) {
  useEffect(() => lockScroll(), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className={`sheet ${title ? '' : 'no-head'} ${className}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        {title ? (
          <header className="sheet-head">
            <h2>{title}</h2>
            <button className="icon-btn ghost" onClick={onClose} aria-label="Close">
              <X size={20} />
            </button>
          </header>
        ) : (
          <button className="sheet-x" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        )}
        {children}
      </div>
    </div>
  )
}
