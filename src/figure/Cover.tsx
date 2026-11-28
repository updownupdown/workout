/**
 * Pre-rendered still of a move on the 3D figure (public/covers/<id>.webp,
 * made by scripts/realistic/render-covers.cjs). Used for list thumbnails and
 * as the placeholder while the live 3D figure loads.
 */
export const coverUrl = (id: string) => `${import.meta.env.BASE_URL}covers/${id}.webp`

interface Props {
  id: string
  /** Mirror for the left side of a sided move. */
  flip?: boolean
  className?: string
  /** Load straight away (e.g. the player stage), not when scrolled into view. */
  eager?: boolean
}

export function Cover({ id, flip, className, eager }: Props) {
  return (
    <img
      className={`cover ${flip ? 'flip' : ''} ${className ?? ''}`}
      src={coverUrl(id)}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
    />
  )
}
