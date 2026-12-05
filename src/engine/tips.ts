import type { Move } from '../data/moves'

/**
 * Picks the single most useful *non-obvious* form cue for a move — prioritising
 * internal alignment, joint safety, weight distribution and bracing cues that
 * aren't already obvious from watching the 3D figure.
 */
const INTERNAL = /\b(ribs?|pelvis|core|glutes?|heels?|toes?|knees?|low back|spine|neck|chin|shoulders?|elbows?|square|level|never|avoid|no |don't|press|squeeze|brace|heavy|glued|soft|track|rooted|down|tall|long|flat|gaze|eyes|palms?)\b/i
const OBVIOUS = /^(start |from |step |lift |raise |lower |bend |reach |open |swing |pull |push |sit |stand |lie |hold a |fold |curl up)/i

export function formTip(m: Move): string | null {
  if (m.cat === 'breath' || m.cat === 'rest' || !m.cues.length) return null
  let best = m.cues[0]
  let bestScore = -1e9
  for (const cue of m.cues) {
    let score = 0
    const matches = cue.match(new RegExp(INTERNAL.source, 'gi'))
    if (matches) score += matches.length * 3
    if (/\b(never|no |don't|ribs|low back|pelvis|heels|track|square|level|brace|glued)\b/i.test(cue)) score += 4
    if (OBVIOUS.test(cue)) score -= 3
    // Prefer concise cues that fit cleanly on a single line.
    if (cue.length <= 42) score += 1
    if (score > bestScore) {
      bestScore = score
      best = cue
    }
  }
  return best
}
