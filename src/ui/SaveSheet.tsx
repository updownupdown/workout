import { useState } from 'react'
import { Bookmark } from 'lucide-react'
import { Sheet } from './Sheet'

/** Name a session before keeping it on Home. */
export function SaveSheet({ initial, onSave, onClose }: { initial: string; onSave: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial)
  const submit = () => {
    onSave(name.trim() || initial)
    onClose()
  }
  return (
    <Sheet title="Save session" onClose={onClose}>
      <form
        className="save-form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label className="search">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label="Session name" maxLength={40} />
        </label>
        <button className="cta" type="submit">
          <Bookmark size={18} /> Save
        </button>
      </form>
    </Sheet>
  )
}
