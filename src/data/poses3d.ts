import type { Anim, Hop, Reach } from '../figure/anim'
import { QUAD } from './poses'
import type { AnchorName, ContactName, PoseInput, View } from '../figure/skeleton'

/**
 * Corrections for the 3D figure, where the 2D drawing took liberties a real
 * body can't (arms passing through the torso in front view, hands lifted
 * off the floor so they show in profile, …). Applied on top of the move's
 * own keyframes before the 3D settle (src/data/settled3d.ts).
 */
export interface Fix3D {
  view?: View
  anchor?: AnchorName
  props?: Anim['props']
  /** Merged into the move's keyframes, by index. */
  frames?: (PoseInput | null)[]
  /** Replace the keyframes entirely (when the view changes or steps are added). */
  replace?: PoseInput[]
  /** Floor contacts per keyframe for the 3D settle (replaces the 2D ones). */
  contacts?: (ContactName[] | null)[]
  /** Extra floor contacts per keyframe, added to the move's own. */
  touch?: (ContactName[] | null)[]
  /** Hands holding on to the body, per keyframe. */
  reach?: (Reach[] | null)[]
  /** Leave the floor (jumps). */
  hop?: Hop[]
  /** Flow through the keyframes without stopping (see Anim.spline). */
  spline?: boolean
  /** Closed loop whose last frame equals its first (see Anim.closed). */
  closed?: boolean
  /** Segment beat weights for natural eccentric/concentric rhythm. */
  beats?: number[]
  /** Whether offline physics settle should enforce static COM balance (default true). */
  balance?: boolean
}

// ---------------------------------------------------------------- building blocks
/**
 * Cross-legged seat, figure facing the viewer: thighs forward and out and
 * turned out at the hip (kneecaps up), shins crossed with the right one in
 * front. Fitted to knee and ankle targets on both bodies.
 */
const CROSS_LEGGED: PoseInput = {
  rHip: 73, rHipX: 48, rHipTw: 83, rKnee: 119, rAnk: 10,
  lHip: 73, lHipX: 47, lHipTw: 78, lKnee: 130, lAnk: 10,
}
/** Soles together, knees out (butterfly), from knees up to knees low. */
const SOLES_TOGETHER: PoseInput[] = [
  // knees comfortably off the floor: realistic hip opening within knee limits
  { lHip: 66, rHip: 66, lHipX: 44, rHipX: 44, lHipTw: 82, rHipTw: 82, lKnee: 136, rKnee: 136, lAnk: 12, rAnk: 12 },
  { lHip: 60, rHip: 60, lHipX: 38, rHipX: 38, lHipTw: 82, rHipTw: 82, lKnee: 140, rKnee: 140, lAnk: 12, rAnk: 12 },
]
/** Hands resting on the knees while sitting cross-legged. */
const HANDS_ON_KNEES: PoseInput = { lSh: 12, rSh: 12, lShX: 48, rShX: 48, lEl: 22, rEl: 22, lShTw: -50, rShTw: -50 }
/** Hands clasped in front of the chest (front view). */
const PRAYER: PoseInput = { lSh: 15, rSh: 15, lShX: 50, rShX: 50, lEl: 100, rEl: 100, lShTw: -90, rShTw: -90 }
/** Hands laced behind the head, elbows wide (side view, relative to the trunk). Fitted to elbow and wrist targets. */
const HANDS_BEHIND_HEAD: PoseInput = { lSh: 190, rSh: 190, lShX: 35, rShX: 35, lShTw: -90, rShTw: -90, lEl: 110, rEl: 110 }
/** Lying on the back, arms resting on the floor by the sides. */
const ARMS_DOWN: PoseInput = { lSh: -8, rSh: -8, lShX: 18, rShX: 18, lEl: 0, rEl: 0 }
/** Lying on the back, arms resting slightly out, palms turned up (savasana, legs up). */
const ARMS_PALMS_UP: PoseInput = { ...ARMS_DOWN, lShX: 24, rShX: 24, lPr: -75, rPr: -75 }
/** Hands on the hips, elbows out and back (side view). Fitted to elbow and wrist targets. */
const HANDS_ON_HIPS: PoseInput = { lSh: -4.5, rSh: -4.5, lShX: 18, rShX: 18, lShTw: -65, rShTw: -65, lEl: 47, rEl: 47 }
/** Hands supporting the low back / sacrum (camel). */
const HANDS_LOW_BACK: PoseInput = { lSh: -28, rSh: -28, lShX: 24, rShX: 24, lShTw: -80, rShTw: -80, lEl: 58, rEl: 58, lWr: -25, rWr: -25 }
/** Top of an upright row: elbows high and out, hands in front of the chest (front view). */
const ROW_TOP: PoseInput = { lSh: 88, rSh: 88, lShX: 22, rShX: 22, lShTw: -75, rShTw: -75, lEl: 152, rEl: 152 }
const ROW_LOW: PoseInput = { lSh: -10, rSh: -10, lShTw: -75, rShTw: -75, lEl: 8, rEl: 8 }
const ROW_MID: PoseInput = { lSh: 35, rSh: 35, lShTw: -90, rShTw: -90, lEl: 95, rEl: 95 }
/** Arms wrapped round the shoulders, left arm on top (front view). */
const HUG: PoseInput = { lSh: 115, lShX: 107, lShTw: -31, lEl: 113, rSh: 150, rShX: 110, rShTw: -7, rEl: 102 }
const HANDS: ContactName[] = ['lHand', 'rHand']
/** Natural strength tempo: slightly slower lowering/eccentric, crisper drive. */
const ECC_CON = [1.18, 0.82]
const CON_ECC = [0.85, 1.15]

const ON_KNEES: Reach[] = [{ hand: 'L', to: 'L_Calf', d: 13 }, { hand: 'R', to: 'R_Calf', d: 13 }]
const ON_FEET: Reach[] = [{ hand: 'L', to: 'L_Foot', d: 7 }, { hand: 'R', to: 'R_Foot', d: 7 }]
const ON_SHINS: Reach[] = [{ hand: 'L', to: 'L_Calf', d: 12 }, { hand: 'R', to: 'R_Calf', d: 12 }]
const ON_HEAD: Reach[] = [{ hand: 'L', to: 'Neck', d: 13 }, { hand: 'R', to: 'Neck', d: 13 }]
const PALMS: Reach[] = [{ hand: 'L', to: 'R_Hand', d: 6 }]
const SOLES: Reach = { hand: 'L', from: 'L_Foot', to: 'R_Foot', d: 11 }
const LOW_BACK: Reach[] = [{ hand: 'L', to: 'Pelvis', d: 15 }, { hand: 'R', to: 'Pelvis', d: 15 }]

const BREATH: Fix3D = {
  frames: [{ ...CROSS_LEGGED, ...HANDS_ON_KNEES }, { ...CROSS_LEGGED, ...HANDS_ON_KNEES, lSh: 14, rSh: 14 }],
  contacts: [['pelvis'], ['pelvis']],
  reach: [ON_KNEES, ON_KNEES],
}
const both = <T,>(p: T, n: number): T[] => Array.from({ length: n }, () => p)
const hands = (n: number) => both(HANDS, n)

export const FIX3D: Record<string, Fix3D> = {
  // jumps leave the floor instead of sliding the feet out and in
  'star-jacks': { hop: [{ from: 0.04, to: 0.42, h: 7 }, { from: 0.54, to: 0.92, h: 7 }], balance: false },
  'squat-jump': { hop: [{ from: 0.3, to: 0.72, h: 14 }], balance: false, beats: [0.85, 1.15] },

  // big, slow circles with straight arms out to the sides (2-DOF scapular rhythm drives shoulder blades)
  'arm-circles': {
    spline: true,
    closed: true,
    view: 'front',
    anchor: 'pelvis',
    replace: [
      { lSh: 140, rSh: 140, lShX: 0, rShX: 0, lShTw: 14, rShTw: 14 },
      { lSh: 126, rSh: 126, lShX: 34, rShX: 34, lShTw: 6, rShTw: 6 },
      { lSh: 90, rSh: 90, lShX: 48, rShX: 48, lShTw: -6, rShTw: -6 },
      { lSh: 56, rSh: 56, lShX: 34, rShX: 34, lShTw: -10, rShTw: -10 },
      { lSh: 42, rSh: 42, lShX: 0, rShX: 0, lShTw: -4, rShTw: -4 },
      { lSh: 56, rSh: 56, lShX: -34, rShX: -34, lShTw: 8, rShTw: 8 },
      { lSh: 90, rSh: 90, lShX: -48, rShX: -48, lShTw: 16, rShTw: 16 },
      { lSh: 126, rSh: 126, lShX: -34, rShX: -34, lShTw: 18, rShTw: 18 },
      { lSh: 140, rSh: 140, lShX: 0, rShX: 0, lShTw: 14, rShTw: 14 },
    ],
  },

  // Real 3D hip circles: sweep out-of-plane (rHipX) as well as forward/back (rHip)
  'leg-circles': {
    spline: true,
    closed: true,
    balance: false,
    replace: [
      { torso: -90, ...ARMS_DOWN, rHip: 92, rHipX: 0, rAnk: 25 },
      { torso: -90, ...ARMS_DOWN, rHip: 78, rHipX: 20, rAnk: 25 },
      { torso: -90, ...ARMS_DOWN, rHip: 62, rHipX: 0, rAnk: 25 },
      { torso: -90, ...ARMS_DOWN, rHip: 78, rHipX: -16, rAnk: 25 },
      { torso: -90, ...ARMS_DOWN, rHip: 92, rHipX: 0, rAnk: 25 },
    ],
    contacts: both(['head', 'back', 'pelvis', 'lHeel'], 5),
    touch: hands(5),
  },

  // Forearm pronation/supination & natural strength tempo
  'db-press': { frames: [{ lPr: -100, rPr: -100 }, { lPr: -100, rPr: -100 }], beats: CON_ECC },
  'band-press': {
    frames: [
      { lSh: 86, rSh: 86, lEl: 92, rEl: 92, lShX: 12, rShX: 12, lPr: -100, rPr: -100 },
      { lSh: 158, rSh: 158, lEl: 8, rEl: 8, lShX: 8, rShX: 8, lPr: -100, rPr: -100 },
    ],
    beats: CON_ECC,
  },
  'db-curl': { frames: [{ lPr: -85, rPr: -85 }, { lPr: -85, rPr: -85 }], beats: CON_ECC },
  'band-curl': { frames: [{ lPr: -85, rPr: -85 }, { lPr: -85, rPr: -85 }], beats: CON_ECC },
  'db-hammer-curl': { beats: CON_ECC },
  'db-lateral': { beats: CON_ECC },
  'band-lateral-raise': { beats: CON_ECC },
  'db-front-raise': { beats: CON_ECC },
  'db-row': { beats: CON_ECC },
  'db-kickback': { beats: CON_ECC },
  'db-rdl': { beats: ECC_CON },
  'band-deadlift': { beats: CON_ECC },
  'db-lunge': { beats: ECC_CON },
  'split-squat': { beats: ECC_CON },
  squat: { beats: ECC_CON },
  'band-squat': { beats: ECC_CON },
  'calf-raises': { beats: CON_ECC },
  'push-up': {
    // Slightly wider hand placement and elbows angled ~45° back
    frames: [{ lShX: 10, rShX: 10 }, { lShX: 22, rShX: 22, lShTw: -20, rShTw: -20 }],
    beats: ECC_CON,
  },
  'knee-push-up': {
    frames: [{ lShX: 10, rShX: 10 }, { lShX: 20, rShX: 20, lShTw: -20, rShTw: -20 }],
    beats: ECC_CON,
  },
  // Single centered goblet dumbbell at chest, elbows tucked inside knees
  'goblet-squat': {
    props: 'goblet',
    beats: ECC_CON,
    frames: [
      { lSh: 26, rSh: 26, lEl: 120, rEl: 120, lShX: -6, rShX: -6, lShTw: -36, rShTw: -36 },
      { torso: 28, head: -14, lSh: 58, rSh: 58, lEl: 118, rEl: 118, lShX: -4, rShX: -4, lShTw: -36, rShTw: -36, lHip: 114, rHip: 114, lKnee: 104, rKnee: 104, lHipX: 16, rHipX: 16, lAnk: -22, rAnk: -22 },
    ],
    reach: [PALMS, PALMS],
  },
  // Pronated bench-press grip, elbows out at ~45° on the floor, press straight over chest
  'db-floor-press': {
    beats: CON_ECC,
    frames: [
      { lSh: 12, rSh: 12, lShX: 46, rShX: 46, lShTw: -28, rShTw: -28, lEl: 88, rEl: 88, lPr: 80, rPr: 80 },
      { lSh: 90, rSh: 90, lShX: 2, rShX: 2, lEl: 4, rEl: 4, lPr: 85, rPr: 85 },
    ],
    touch: [['lElbow', 'rElbow'], null],
  },
  'db-pullover': { beats: ECC_CON },

  // From all fours, lower one forearm, then the other, then step back into the plank
  plank: {
    replace: [
      { torso: 78, head: -10, lSh: 78, rSh: 78, lWr: 90, rWr: 90, lHip: 78, rHip: 78, lKnee: 90, rKnee: 90, lAnk: 90, rAnk: 90 },
      { torso: 84, head: -10, lSh: 84, rSh: 80, lEl: 18, rEl: 90, lWr: 90, rWr: 0, rPr: 85, lHip: 84, rHip: 84, lKnee: 90, rKnee: 90, lAnk: 90, rAnk: 90 },
      { torso: 88, head: -10, lSh: 84, rSh: 84, lEl: 90, rEl: 90, lWr: 0, rWr: 0, lPr: 85, rPr: 85, lHip: 88, rHip: 88, lKnee: 90, rKnee: 90, lAnk: 90, rAnk: 90 },
      { torso: 80, lSh: 80, rSh: 80, lEl: 90, rEl: 90, lPr: 85, rPr: 85, lAnk: 5, rAnk: 5 },
    ],
    contacts: [
      ['lHand', 'rHand', 'lKnee', 'rKnee', 'lToe', 'rToe'],
      ['lHand', 'rElbow', 'rHand', 'lKnee', 'rKnee', 'lToe', 'rToe'],
      ['lElbow', 'rElbow', 'lHand', 'rHand', 'lKnee', 'rKnee', 'lToe', 'rToe'],
      ['lElbow', 'rElbow', 'lHand', 'rHand', 'lToe', 'rToe'],
    ],
  },
  // One-arm-at-a-time plank up-down sequence instead of simultaneous levitation
  'plank-up-down': {
    replace: [
      { torso: 80, lSh: 80, rSh: 80, lEl: 90, rEl: 90, lPr: 85, rPr: 85, lAnk: 5, rAnk: 5 },
      { torso: 76, lSh: 80, rSh: 74, lEl: 90, rEl: 16, lWr: 0, lPr: 85, rWr: 90, lAnk: 5, rAnk: 5 },
      { torso: 69, lSh: 69, rSh: 69, lEl: 0, rEl: 0, lWr: 90, rWr: 90, lAnk: 5, rAnk: 5 },
      { torso: 76, lSh: 74, rSh: 80, lEl: 16, rEl: 90, lWr: 90, rWr: 0, rPr: 85, lAnk: 5, rAnk: 5 },
    ],
    contacts: [
      ['lElbow', 'rElbow', 'lHand', 'rHand', 'lToe', 'rToe'],
      ['lElbow', 'lHand', 'rHand', 'lToe', 'rToe'],
      ['lHand', 'rHand', 'lToe', 'rToe'],
      ['lHand', 'rElbow', 'rHand', 'lToe', 'rToe'],
    ],
  },
  // Alternating left and right shoulder taps in a stable wide-foot plank
  'shoulder-taps': {
    replace: [
      { torso: 69, lSh: 69, rSh: 69, lWr: 90, rWr: 90, lHipX: 10, rHipX: 10, lAnk: 5, rAnk: 5 },
      { torso: 69, lSh: 69, lWr: 90, rSh: 88, rShX: -26, rShTw: -35, rEl: 122, rWr: 0, lHipX: 10, rHipX: 10, lAnk: 5, rAnk: 5 },
      { torso: 69, lSh: 69, rSh: 69, lWr: 90, rWr: 90, lHipX: 10, rHipX: 10, lAnk: 5, rAnk: 5 },
      { torso: 69, rSh: 69, rWr: 90, lSh: 88, lShX: -26, lShTw: -35, lEl: 122, lWr: 0, lHipX: 10, rHipX: 10, lAnk: 5, rAnk: 5 },
    ],
    contacts: [
      ['lHand', 'rHand', 'lToe', 'rToe'],
      ['lHand', 'lToe', 'rToe'],
      ['lHand', 'rHand', 'lToe', 'rToe'],
      ['rHand', 'lToe', 'rToe'],
    ],
    reach: [
      null,
      [{ hand: 'R', to: 'L_UpperArm', d: 9 }],
      null,
      [{ hand: 'L', to: 'R_UpperArm', d: 9 }],
    ],
  },

  // ear toward the shoulder: a neck tilts about 40 degrees each way
  'neck-release': { frames: [{ head: -40 }, { head: 40 }] },
  // mountain pose: palms open forward
  mountain: { frames: [null, { lPr: -80, rPr: -80 }] },
  // sit lower, thighs closer to level, arms alongside the ears
  chair: { frames: [null, { torso: 32, lHip: 104, rHip: 104, lKnee: 98, rKnee: 98, lAnk: -28, rAnk: -28 }] },
  // Warrior II / Triangle / Side Angle / Reverse Warrior / Half Moon: turnout + gaze + hand contact
  'warrior-2': {
    frames: [null, { headTw: -68, lHipTw: 16 }],
  },
  triangle: {
    frames: [null, { rHipTw: 78, rAnk: 18, lHipTw: 16, headTw: 45, rShX: 10 }],
    reach: [null, [{ hand: 'R', to: 'R_Calf', d: 10 }]],
  },
  'side-angle': {
    frames: [null, { lHipTw: 16, headTw: 42, rSh: 52, rEl: 92, rShX: 18, rShTw: -45 }],
    reach: [null, [{ hand: 'R', from: 'R_Forearm', to: 'R_Thigh', d: 14 }]],
  },
  'reverse-warrior': {
    frames: [null, { lHipTw: 16, headTw: -45 }],
  },
  'half-moon': {
    frames: [{ lHip: 0, rHip: 0 }, { rHipTw: 75, rWr: 80, headTw: 35 }],
    touch: [null, ['rHand', 'rHeel', 'rToe']],
  },

  // seated, facing the viewer: cross-legged & butterfly
  'box-breath': BREATH,
  'coherent-breath': BREATH,
  'relax-478': BREATH,
  'sigh-breath': BREATH,
  'extended-exhale': BREATH,
  'triangle-breath': BREATH,
  'seated-side-bend': {
    frames: [CROSS_LEGGED, { ...CROSS_LEGGED, spine: 28, head: 10, lSh: 36, lEl: 12, lWr: 75, rSh: 172 }],
    contacts: [['pelvis'], ['pelvis', 'lHand']],
  },
  butterfly: {
    frames: SOLES_TOGETHER.map((legs) => ({ ...legs, ...HANDS_ON_KNEES, lShX: 52, rShX: 52, lEl: 38, rEl: 38 })),
    contacts: [['pelvis', 'lHeel', 'rHeel'], ['pelvis', 'lHeel', 'rHeel']],
    reach: [[...ON_FEET, SOLES], [...ON_FEET, SOLES]],
  },
  'straddle-side': {
    frames: [
      { lHip: 50, rHip: 50, lHipX: 45, rHipX: 45, lAnk: -15, rAnk: -15 },
      { lHip: 50, rHip: 50, lHipX: 45, rHipX: 45, lAnk: -15, rAnk: -15, spine: -34, head: -12, rSh: 38, rEl: 24, lSh: 174 },
    ],
    contacts: [['pelvis', 'lHeel', 'rHeel'], ['pelvis', 'lHeel', 'rHeel']],
  },

  // front view: arms in front of the body, not through it
  'open-hug': {
    frames: [{ lShX: -15, rShX: -15 }, HUG],
    reach: [null, [{ hand: 'L', to: 'R_UpperArm', d: 8 }, { hand: 'R', to: 'L_UpperArm', d: 10 }]],
  },
  'band-pull-apart': { frames: [{ lSh: 90, rSh: 90, lShX: 85, rShX: 85, lEl: 0, rEl: 0 }, { lShX: 8, rShX: 8 }], beats: CON_ECC },
  'sumo-squat': { frames: both(PRAYER, 2), reach: both(PALMS, 2), beats: ECC_CON },
  'lateral-lunge': { frames: both(PRAYER, 2), reach: both(PALMS, 2), beats: ECC_CON },
  'band-walk': { frames: both(PRAYER, 2), reach: both(PALMS, 2) },
  'cross-shoulder': {
    frames: [null, { rSh: 90, rShX: 132, rEl: 0, lSh: 30, lShX: 70, lEl: 100, lShTw: -90 }],
    reach: [null, [{ hand: 'L', to: 'R_Forearm', d: 7 }]],
  },
  'triceps-stretch': {
    frames: [null, { rSh: 172, rEl: 150, rShTw: 90, lSh: 160, lEl: 90, lShTw: 90 }],
    reach: [null, [{ hand: 'L', to: 'R_Forearm', d: 6 }]],
  },
  'db-upright-row': {
    replace: [ROW_LOW, ROW_MID, ROW_TOP, ROW_MID],
    beats: [0.9, 0.9, 1.1, 1.1],
  },

  // Side plank & dips: flat palm on floor, stacked feet
  'side-plank': {
    frames: [
      { rWr: 80, lHip: 0, rHip: 0, lKnee: 0, rKnee: 0 },
      { rWr: 80, lHip: 0, rHip: 0, lKnee: 0, rKnee: 0, headTw: 20 },
    ],
    touch: [['rHand'], ['rHand']],
  },
  'side-plank-dips': {
    frames: [
      { rWr: 80, lHip: 0, rHip: 0, lKnee: 0, rKnee: 0 },
      { rWr: 80, lHip: 16, rHip: -16, lKnee: 0, rKnee: 0 },
    ],
    touch: [['rHand'], ['rHand']],
  },

  // Reverse tabletop & floor dips: flat hands behind hips, fingers forward
  'reverse-table': {
    beats: CON_ECC,
    frames: [
      { torso: -34, lSh: -24, rSh: -24, lEl: 14, rEl: 14, lWr: 85, rWr: 85, lHip: 72, rHip: 72, lKnee: 98, rKnee: 98, lAnk: 0, rAnk: 0 },
      { torso: -88, head: -8, lSh: -88, rSh: -88, lEl: 0, rEl: 0, lWr: 85, rWr: 85, lHip: 0, rHip: 0, lKnee: 90, rKnee: 90, lAnk: 0, rAnk: 0 },
    ],
    contacts: [['pelvis', 'lHand', 'rHand', 'lHeel', 'rHeel'], ['lHand', 'rHand', 'lHeel', 'rHeel', 'lToe', 'rToe']],
  },
  'floor-dips': {
    beats: ECC_CON,
    frames: [
      { torso: -24, lSh: -24, rSh: -24, lEl: 4, rEl: 4, lWr: 85, rWr: 85, lHip: 86, rHip: 86, lKnee: 94, rKnee: 94 },
      { torso: -38, lSh: -60, rSh: -60, lEl: 54, rEl: 54, lWr: 80, rWr: 80, lHip: 106, rHip: 106, lKnee: 102, rKnee: 102 },
    ],
    contacts: [['lHand', 'rHand', 'lHeel', 'rHeel'], ['lHand', 'rHand', 'lHeel', 'rHeel']],
  },

  // Pike push-up: elbows bent up/out, hands flat, crown lowers between hands (not forearms on floor)
  'pike-push-up': {
    beats: ECC_CON,
    frames: [
      { torso: 135, head: 5, lSh: 175, rSh: 175, lWr: 50, rWr: 50, lHip: 112, rHip: 112, lKnee: 0, rKnee: 0, lAnk: -20, rAnk: -20 },
      { torso: 140, spine: 6, head: 10, lSh: 118, rSh: 118, lShX: 28, rShX: 28, lShTw: -24, rShTw: -24, lEl: 86, rEl: 86, lWr: 78, rWr: 78, lHip: 118, rHip: 118, lKnee: 0, rKnee: 0, lAnk: -8, rAnk: -8 },
    ],
    contacts: [['lHand', 'rHand', 'lHeel', 'rHeel', 'lToe', 'rToe'], ['lHand', 'rHand', 'lToe', 'rToe']],
  },

  // World's greatest stretch: inside hand flat on mat, chest rotates open, top arm reaches up
  'worlds-greatest': {
    frames: [
      null,
      {
        torso: 54, spine: 4, head: -14,
        twist: -54, headTw: -38,
        rHip: 112, rKnee: 102, rHipX: 12, rAnk: 0,
        lHip: -24, lKnee: 36, lAnk: 90,
        lSh: 68, lEl: 0, lWr: 85, lShX: -8,
        rSh: 92, rEl: 0, rShX: 72, rShTw: 20, rWr: 0,
      },
    ],
    contacts: [['rHeel', 'rToe', 'lKnee', 'lToe'], ['rHeel', 'rToe', 'lKnee', 'lToe', 'lHand']],
  },

  // Lizard: both hands flat inside front foot, front hip opens out slightly
  lizard: {
    frames: [
      { rHipX: 16, rHipTw: 12, rShX: -8, lShX: -2 },
      {
        torso: 66, spine: 4, head: -14,
        rHip: 142, rKnee: 112, rHipX: 26, rHipTw: 18, rAnk: 0,
        lHip: 18, lKnee: 36, lAnk: 90,
        lSh: 68, rSh: 68, lShX: -4, rShX: -18, lEl: 0, rEl: 0, lWr: 85, rWr: 85,
      },
    ],
    contacts: [['rHeel', 'rToe', 'lKnee', 'lToe'], ['rHeel', 'rToe', 'lHand', 'rHand', 'lKnee', 'lToe']],
  },

  // Chest opener: hands clasped behind the back, chest lifted
  'chest-opener': {
    frames: [null, { spine: -14, head: -10, lSh: -38, rSh: -38, lShX: -22, rShX: -22, lShTw: 32, rShTw: 32, lEl: 16, rEl: 16 }],
    reach: [null, PALMS],
  },

  // standing on the right foot only: body and raised leg form one long line
  'single-leg-deadlift': { frames: [null, { torso: 94, rHip: 92, lHip: -6, lSh: 92, rSh: 92 }], beats: ECC_CON },
  'hip-hinge': { frames: [HANDS_ON_HIPS, { ...HANDS_ON_HIPS, torso: 70, lHip: 90, rHip: 90, lKnee: 22, rKnee: 22 }], beats: ECC_CON },
  // knees wide, palms flat together at the sternum with elbows inside the knees
  garland: {
    frames: [
      null,
      { lHipX: 36, rHipX: 36, lHipTw: 32, rHipTw: 32, lSh: 42, rSh: 42, lEl: 112, rEl: 112, lShX: 22, rShX: 22, lShTw: -55, rShTw: -55, lWr: -48, rWr: -48 },
    ],
    reach: [null, PALMS],
  },
  // Camel: knees down, toes tucked, hands supporting low back / sacrum
  camel: {
    frames: [
      { lAnk: 50, rAnk: 50, ...HANDS_LOW_BACK },
      { torso: -12, spine: -38, head: -26, lHip: -12, rHip: -12, lKnee: 90, rKnee: 90, lAnk: 50, rAnk: 50, ...HANDS_LOW_BACK },
    ],
    contacts: [['rKnee', 'lKnee', 'rToe', 'lToe'], ['rKnee', 'lKnee', 'rToe', 'lToe']],
    reach: [LOW_BACK, LOW_BACK],
  },
  'cat-cow': { frames: [{ spine: 38, head: 32 }, { spine: -30, head: -32 }] },
  tree: { reach: [null, [{ hand: 'L', from: 'L_Foot', to: 'R_Thigh', d: 30 }, ...PALMS]] },
  'half-lift': {
    reach: [
      [{ hand: 'L', to: 'L_Foot', d: 12 }, { hand: 'R', to: 'R_Foot', d: 12 }],
      [{ hand: 'L', to: 'L_Calf', d: 24 }, { hand: 'R', to: 'R_Calf', d: 24 }],
    ],
    frames: [null, { spine: -8, head: -28, lKnee: 14, rKnee: 14 }],
  },
  // Happy baby: knees wide toward armpits, shins vertical, hands holding outer feet
  'happy-baby': {
    frames: [
      { ...ARMS_DOWN, lShX: 26, rShX: 26, lHipX: 16, rHipX: 16 },
      { torso: -90, lHip: 132, rHip: 132, lHipX: 38, rHipX: 38, lHipTw: 24, rHipTw: 24, lKnee: 86, rKnee: 86, lAnk: -10, rAnk: -10, lSh: 94, rSh: 94, lShX: 32, rShX: 32, lEl: 16, rEl: 16 },
    ],
    touch: [HANDS, null],
    reach: [null, ON_FEET],
  },
  'rolling-ball': { reach: both(ON_SHINS, 2), balance: false },
  dancer: { reach: [null, [{ hand: 'R', to: 'R_Foot', d: 7 }]] },
  'quad-stretch': { reach: [null, [{ hand: 'R', to: 'R_Foot', d: 7 }]] },

  // hands behind the head: elbows out to the sides
  'good-morning': { frames: both(HANDS_BEHIND_HEAD, 2), reach: both(ON_HEAD, 2), beats: ECC_CON },
  // Bicycle crunch: keep pelvis/low back grounded and extended heel cleanly off the mat
  bicycle: {
    spline: true,
    balance: false,
    frames: [
      { rot: 0, lSh: 160, rSh: 160, lShX: 38, rShX: 38, lShTw: -78, rShTw: -78, lEl: 112, rEl: 112, spine: 34, head: 10, twist: -34, rHip: 106, rKnee: 104, lHip: 44, lKnee: 6, lAnk: 25, rAnk: 25 },
      { rot: 0, lSh: 160, rSh: 160, lShX: 38, rShX: 38, lShTw: -78, rShTw: -78, lEl: 112, rEl: 112, spine: 34, head: 10, twist: 34, lHip: 106, lKnee: 104, rHip: 44, rKnee: 6, lAnk: 25, rAnk: 25 },
    ],
    contacts: [['mid', 'pelvis'], ['mid', 'pelvis']],
    reach: both(ON_HEAD, 2),
  },
  // Double-leg stretch: hug shins -> reach long -> circle arms wide back to shins
  'double-leg-stretch': {
    spline: true,
    balance: false,
    replace: [
      { torso: -90, spine: 30, head: 14, lSh: 55, rSh: 55, lEl: 42, rEl: 42, lHip: 118, rHip: 118, lKnee: 118, rKnee: 118, lAnk: 20, rAnk: 20 },
      { torso: -90, spine: 30, head: 14, lSh: 162, rSh: 162, lEl: 4, rEl: 4, lHip: 44, rHip: 44, lKnee: 0, rKnee: 0, lAnk: 35, rAnk: 35 },
      { torso: -90, spine: 30, head: 14, lSh: 96, rSh: 96, lShX: 52, rShX: 52, lEl: 20, rEl: 20, lHip: 85, rHip: 85, lKnee: 68, rKnee: 68, lAnk: 25, rAnk: 25 },
    ],
    contacts: both(['mid', 'pelvis'], 3),
  },

  // Cyclical core / cardio moves flow cleanly with Catmull-Rom splines
  march: { spline: true },
  'mountain-climbers': { spline: true },
  'flutter-kicks': { spline: true, frames: both(ARMS_DOWN, 2), touch: hands(2) },
  swimming: { spline: true },
  scissors: { spline: true, balance: false },

  // lying down: arms rest on the floor
  savasana: { frames: [ARMS_DOWN, ARMS_PALMS_UP], touch: hands(2) },
  'glute-bridge': { frames: [ARMS_DOWN, null], touch: hands(2), beats: CON_ECC },
  'bridge-pose': { frames: [ARMS_DOWN, null], touch: hands(2) },
  'band-bridge': { frames: [ARMS_DOWN, null], touch: hands(2), beats: CON_ECC },
  'single-leg-bridge': { frames: [ARMS_DOWN, null], touch: hands(2), beats: CON_ECC },
  'shoulder-bridge': { touch: hands(2) },
  'bridge-march': { touch: hands(2) },
  'knees-chest': { frames: [ARMS_DOWN, null], touch: [HANDS, null] },
  // right ankle crosses left knee; right knee opens wide while hands reach around the back of the left knee/thigh cleanly
  'figure-four': {
    frames: [
      ARMS_DOWN,
      {
        rHip: 76, rKnee: 112, rHipX: 40, rHipTw: 70,
        lHip: 108, lKnee: 94, lHipX: 6,
        lSh: 76, lShX: 26, lShTw: -36, lEl: 38,
        rSh: 76, rShX: -2, rShTw: -16, rEl: 36,
      },
    ],
    touch: [HANDS, null],
    reach: [null, [
      { hand: 'L', to: 'L_Calf', d: 14 }, { hand: 'R', to: 'L_Calf', d: 14 },
      { hand: 'R', from: 'R_Foot', to: 'L_Calf', d: 10 },
    ]],
  },
  'legs-up': { frames: [ARMS_DOWN, ARMS_PALMS_UP], touch: hands(2) },
  'leg-lifts': { frames: both(ARMS_DOWN, 2), touch: hands(2), beats: CON_ECC },
  'toe-taps': { frames: both(ARMS_DOWN, 4), touch: hands(4) },
  'reverse-crunch': { frames: [ARMS_DOWN, { ...ARMS_DOWN, lSh: -14, rSh: -14 }], touch: hands(2), balance: false },
  'hollow-hold': { frames: [ARMS_DOWN, null], touch: [HANDS, null], balance: false },
  crunch: { touch: [HANDS, null] },
  'roll-up': { touch: [HANDS, null, null, null] },

  // prone backbends
  locust: { frames: [{ lShX: 10, rShX: 10 }, { spine: -30, head: -8, lSh: -20, rSh: -20, lHip: -16, rHip: -16 }], touch: [HANDS, null] },
  // Upward dog: straight arms, chest open, thighs and pelvis lifted off the mat on tops of feet
  'up-dog': {
    frames: [
      null,
      { torso: 46, spine: -38, head: -16, lSh: 28, rSh: 28, lEl: 0, rEl: 0, lWr: 88, rWr: 88, lHip: -6, rHip: -6, lKnee: 0, rKnee: 0, lAnk: 90, rAnk: 90 },
    ],
    contacts: [['lHand', 'rHand', 'lToe', 'rToe'], ['lHand', 'rHand', 'lToe', 'rToe']],
  },
  superman: { touch: [HANDS, null] },
  // Cobra: hands tucked under shoulders, elbows hugging ribs, pelvis grounded
  cobra: {
    frames: [null, { torso: 88, spine: -54, head: -14, lSh: -20, rSh: -20, lShX: 4, rShX: 4, lEl: 92, rEl: 92, lWr: 65, rWr: 65 }],
    touch: [HANDS, HANDS],
  },
  sphinx: { touch: [HANDS, ['lHand', 'rHand', 'lElbow', 'rElbow']], frames: [null, { lWr: -15, rWr: -15 }] },

  // all fours and folds
  child: {
    frames: [
      { rot: 0, torso: 0, spine: 0, head: 0, lSh: 4, rSh: 4, lEl: 6, rEl: 6, lWr: 0, rWr: 0, lHip: 92, rHip: 92, lKnee: 152, rKnee: 152, lHipX: 8, rHipX: 8, lAnk: 85, rAnk: 85 },
      { torso: 96, spine: 16, head: 10, lSh: 176, rSh: 176, lEl: 0, rEl: 0, lWr: 0, rWr: 0, lHip: 152, rHip: 152, lKnee: 152, rKnee: 152, lHipX: 16, rHipX: 16, lAnk: 85, rAnk: 85 },
    ],
    contacts: [['rKnee', 'lKnee', 'rToe', 'lToe'], ['lHand', 'rHand', 'rKnee', 'lKnee', 'rToe', 'lToe']],
  },
  puppy: { frames: [null, { lSh: 184, rSh: 184, lEl: 0, rEl: 0, lWr: 0, rWr: 0 }] },
  dolphin: { frames: [{ lSh: 90, rSh: 90, lEl: 90, rEl: 90, lWr: 0, rWr: 0, lHip: 90, rHip: 90 }, null] },

  // Jogging in place: pass through upright standing so the body doesn't dip mid-step
  'high-knees': {
    spline: true,
    balance: false,
    replace: [
      { rHip: 90, rKnee: 95, lSh: 50, rSh: -35, lEl: 80, rEl: 80, lAnk: 20 },
      { lSh: 8, rSh: 8, lEl: 80, rEl: 80, lAnk: 6, rAnk: 6 },
      { lHip: 90, lKnee: 95, rSh: 50, lSh: -35, lEl: 80, rEl: 80, rAnk: 20 },
      { lSh: 8, rSh: 8, lEl: 80, rEl: 80, lAnk: 6, rAnk: 6 },
    ],
  },
  'butt-kicks': {
    spline: true,
    balance: false,
    replace: [
      { rHip: -5, rKnee: 135, rAnk: 40, lSh: 35, rSh: -25, lEl: 70, rEl: 70, lAnk: 6 },
      { lSh: 5, rSh: 5, lEl: 70, rEl: 70, lAnk: 6, rAnk: 6 },
      { lHip: -5, lKnee: 135, lAnk: 40, rSh: 35, lSh: -25, lEl: 70, rEl: 70, rAnk: 6 },
      { lSh: 5, rSh: 5, lEl: 70, rEl: 70, lAnk: 6, rAnk: 6 },
    ],
  },
  pigeon: {
    replace: [
      QUAD,
      { ...QUAD, rHip: 125, rKnee: 115, rHipTw: -45, rHipX: 14, rAnk: 20 },
      {
        torso: 58, spine: -14, head: -18,
        rHip: 96, rKnee: 100, rHipTw: -75, rHipX: 22, rAnk: 0,
        lHip: -28, lKnee: 0, lAnk: 90, lHipX: 0, lHipTw: 0,
        lSh: 58, rSh: 58, lEl: 5, rEl: 5, lWr: 90, rWr: 90,
      },
    ],
    contacts: [
      ['lKnee', 'rKnee', 'lToe', 'rToe', 'lHand', 'rHand'],
      ['lKnee', 'lToe', 'lHand', 'rHand'],
      ['rKnee', 'rHeel', 'pelvis', 'lKnee', 'lToe', 'lHand', 'rHand'],
    ],
  },
}

const fixed = new WeakMap<Anim, Anim>()

/** A move's animation as the 3D figure should play it. */
export function for3D(anim: Anim): Anim {
  const f = anim.id ? FIX3D[anim.id] : undefined
  if (!f) return anim
  const hit = fixed.get(anim)
  if (hit) return hit
  const frames = f.replace ?? anim.frames.map((fr, i) => (f.frames?.[i] ? { ...fr, ...f.frames[i] } : fr))
  const out: Anim = {
    ...anim,
    view: f.view ?? anim.view,
    anchor: f.anchor ?? anim.anchor,
    props: f.props ?? anim.props,
    frames,
    // a null entry keeps the move's own contacts for that keyframe
    contacts: f.contacts
      ? f.contacts.map((c, i) => c ?? (f.replace ? null : anim.contacts?.[i] ?? null))
      : f.replace ? undefined : anim.contacts,
    touch: f.touch,
    reach: f.reach,
    hop: f.hop,
    spline: f.spline ?? anim.spline,
    closed: f.closed ?? anim.closed,
    beats: f.beats ?? anim.beats,
    balance: f.balance ?? anim.balance,
  }
  fixed.set(anim, out)
  return out
}
