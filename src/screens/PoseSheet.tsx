import { Cover } from '../figure/Cover'
import { MOVES } from '../data/moves'

/** Dev-only contact sheet of every move's cover: open with ?poses */
export function PoseSheet() {
  return (
    <div className="pose-sheet">
      {MOVES.map((m) => (
        <div key={m.id} className="pose-row">
          <div className="pose-name">{m.name}</div>
          <Cover id={m.id} />
        </div>
      ))}
    </div>
  )
}
