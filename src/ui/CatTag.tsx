import type { Category } from '../data/moves'
import { CAT_META } from '../data/moves'
import { CAT_ICON } from './icons'

/** Move type as a colour-coded icon and label (no pill). */
export function CatTag({ cat, size = 14, extra }: { cat: Category; size?: number; extra?: string }) {
  const Icon = CAT_ICON[cat]
  const meta = CAT_META[cat]
  return (
    <span className="cat-tag" style={{ ['--c' as string]: meta.color }}>
      <Icon size={size} strokeWidth={2.3} />
      {meta.label}
      {extra && <span className="cat-extra">{extra}</span>}
    </span>
  )
}
