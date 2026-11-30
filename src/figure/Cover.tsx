/**
 * Pre-rendered still of a move on the 3D figure (public/covers/<id>.webp,
 * made by scripts/realistic/render-covers.cjs). Used for list thumbnails and
 * as the placeholder while the live 3D figure loads. `tight` covers are square
 * crops around the figure (scripts/realistic/tight-covers.py).
 */
export const coverUrl = (id: string, tight = false) => `${import.meta.env.BASE_URL}covers/${tight ? 'tight/' : ''}${id}.webp`

interface Props {
  id: string
  /** Mirror for the left side of a sided move. */
  flip?: boolean
  className?: string
  /** Load straight away (e.g. the player stage), not when scrolled into view. */
  eager?: boolean
  /** Square crop around the figure (public/covers/tight/), for small thumbnails. */
  tight?: boolean
}

export function Cover({ id, flip, className, eager, tight }: Props) {
  return (
    <img
      className={`cover ${flip ? 'flip' : ''} ${className ?? ''}`}
      src={coverUrl(id, tight)}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
    />
  )
}
