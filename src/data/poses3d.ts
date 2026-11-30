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
  /** Merged into the move's keyframes, by index. */
  frames?: (PoseInput | null)[]
  /** Replace the keyframes entirely (when the view changes). */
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
  // knees well off the floor: most people's hips don't open flat
  { lHip: 64, rHip: 64, lHipX: 46, rHipX: 46, lHipTw: 85, rHipTw: 85, lKnee: 141, rKnee: 141, lAnk: 10, rAnk: 10 },
  { lHip: 58, rHip: 58, lHipX: 38, rHipX: 38, lHipTw: 84, rHipTw: 84, lKnee: 143, rKnee: 143, lAnk: 10, rAnk: 10 },
]
/** Hands resting on the knees while sitting cross-legged. */
const HANDS_ON_KNEES: PoseInput = { lSh: 12, rSh: 12, lShX: 48, rShX: 48, lEl: 22, rEl: 22, lShTw: -50, rShTw: -50 }
/** Hands clasped in front of the chest (front view). */
const PRAYER: PoseInput = { lSh: 15, rSh: 15, lShX: 50, rShX: 50, lEl: 100, rEl: 100, lShTw: -90, rShTw: -90 }
/** Hands laced behind the head, elbows wide (side view, relative to the trunk). Fitted to elbow and wrist targets. */
const HANDS_BEHIND_HEAD: PoseInput = { lSh: 192, rSh: 192, lShX: 35, rShX: 35, lShTw: -90, rShTw: -90, lEl: 110, rEl: 110 }
/** Lying on the back, arms resting on the floor by the sides. */
const ARMS_DOWN: PoseInput = { lSh: -8, rSh: -8, lShX: 18, rShX: 18, lEl: 0, rEl: 0 }
/** Hands on the hips, elbows out and back (side view). Fitted to elbow and wrist targets. */
const HANDS_ON_HIPS: PoseInput = { lSh: -4.5, rSh: -4.5, lShX: 18, rShX: 18, lShTw: -65, rShTw: -65, lEl: 47, rEl: 47 }
/** Top of an upright row: elbows high and out, hands in front of the chest (front view). */
const ROW_TOP: PoseInput = { lSh: 88, rSh: 88, lShX: 22, rShX: 22, lShTw: -75, rShTw: -75, lEl: 152, rEl: 152 }
const ROW_LOW: PoseInput = { lSh: -10, rSh: -10, lShTw: -75, rShTw: -75, lEl: 8, rEl: 8 }
const ROW_MID: PoseInput = { lSh: 35, rSh: 35, lShTw: -130, rShTw: -130, lEl: 95, rEl: 95 }
/** Arms wrapped round the shoulders, left arm on top (front view). */
const HUG: PoseInput = { lSh: 115, lShX: 107, lShTw: -31, lEl: 113, rSh: 150, rShX: 110, rShTw: -7, rEl: 102 }
const HANDS: ContactName[] = ['lHand', 'rHand']

const ON_KNEES: Reach[] = [{ hand: 'L', to: 'L_Calf', d: 13 }, { hand: 'R', to: 'R_Calf', d: 13 }]
const ON_FEET: Reach[] = [{ hand: 'L', to: 'L_Foot', d: 7 }, { hand: 'R', to: 'R_Foot', d: 7 }]
const ON_SHINS: Reach[] = [{ hand: 'L', to: 'L_Calf', d: 12 }, { hand: 'R', to: 'R_Calf', d: 12 }]
const ON_HEAD: Reach[] = [{ hand: 'L', to: 'Neck', d: 13 }, { hand: 'R', to: 'Neck', d: 13 }]
const PALMS: Reach[] = [{ hand: 'L', to: 'R_Hand', d: 6 }]
const SOLES: Reach = { hand: 'L', from: 'L_Foot', to: 'R_Foot', d: 11 }

const BREATH: Fix3D = {
  frames: [{ ...CROSS_LEGGED, ...HANDS_ON_KNEES }, { ...CROSS_LEGGED, ...HANDS_ON_KNEES, lSh: 14, rSh: 14 }],
  contacts: [['pelvis'], ['pelvis']],
  reach: [ON_KNEES, ON_KNEES],
}
const both = <T,>(p: T, n: number): T[] => Array.from({ length: n }, () => p)
const hands = (n: number) => both(HANDS, n)

export const FIX3D: Record<string, Fix3D> = {
  // jumps leave the floor instead of sliding the feet out and in
  'star-jacks': { hop: [{ from: 0.04, to: 0.42, h: 7 }, { from: 0.54, to: 0.92, h: 7 }] },
  'squat-jump': { hop: [{ from: 0.3, to: 0.72, h: 14 }] },

  // big, slow circles with straight arms out to the sides: each hand traces a
  // wide circle (a full sagittal circle takes the arm behind the back further
  // than a shoulder goes)
  'arm-circles': {
    spline: true,
    view: 'front',
    anchor: 'pelvis',
    replace: [
      { lSh: 130, rSh: 130, lShX: 0, rShX: 0 },
      { lSh: 118, rSh: 118, lShX: 28, rShX: 28 },
      { lSh: 90, rSh: 90, lShX: 40, rShX: 40 },
      { lSh: 62, rSh: 62, lShX: 28, rShX: 28 },
      { lSh: 50, rSh: 50, lShX: 0, rShX: 0 },
      { lSh: 62, rSh: 62, lShX: -28, rShX: -28 },
      { lSh: 90, rSh: 90, lShX: -40, rShX: -40 },
      { lSh: 118, rSh: 118, lShX: -28, rShX: -28 },
      { lSh: 130, rSh: 130, lShX: 0, rShX: 0 },
    ],
  },
  // palms face forward at the shoulders and overhead
  'db-press': { frames: [{ lPr: -100, rPr: -100 }, { lPr: -100, rPr: -100 }] },
  // From all fours, lower one forearm, then the other, then step back into
  // the plank: dropping both at once can't be balanced.
  plank: {
    replace: [
      { torso: 78, head: -10, lSh: 78, rSh: 78, lWr: 90, rWr: 90, lHip: 78, rHip: 78, lKnee: 90, rKnee: 90, lAnk: 90, rAnk: 90 },
      { torso: 84, head: -10, lSh: 84, rSh: 80, lEl: 18, rEl: 90, lWr: 90, rWr: 0, lHip: 84, rHip: 84, lKnee: 90, rKnee: 90, lAnk: 90, rAnk: 90 },
      { torso: 88, head: -10, lSh: 84, rSh: 84, lEl: 90, rEl: 90, lWr: 0, rWr: 0, lHip: 88, rHip: 88, lKnee: 90, rKnee: 90, lAnk: 90, rAnk: 90 },
      { torso: 80, lSh: 80, rSh: 80, lEl: 90, rEl: 90, lAnk: 5, rAnk: 5 },
    ],
    contacts: [
      ['lHand', 'rHand', 'lKnee', 'rKnee', 'lToe', 'rToe'],
      ['lHand', 'rElbow', 'lKnee', 'rKnee', 'lToe', 'rToe'],
      ['lElbow', 'rElbow', 'lKnee', 'rKnee', 'lToe', 'rToe'],
      ['lElbow', 'rElbow', 'lToe', 'rToe'],
    ],
  },
  // ear toward the shoulder: a neck tilts about 40 degrees each way
  'neck-release': { frames: [{ head: -40 }, { head: 40 }] },
  // sit lower, thighs closer to level, arms alongside the ears
  chair: { frames: [null, { torso: 32, lHip: 104, rHip: 104, lKnee: 98, rKnee: 98, lAnk: -28, rAnk: -28 }] },
  'shoulder-taps': {
    frames: [null, { rSh: 115, rEl: 150, rWr: 0 }],
    reach: [null, [{ hand: 'R', to: 'L_UpperArm', d: 7 }]],
  },
  'half-moon': { frames: [{ lHip: 0, rHip: 0 }, null], touch: [null, ['rHand', 'rHeel', 'rToe']] },
  // seated, facing the viewer: in 2D the shins folded back under the body
  'box-breath': BREATH,
  'coherent-breath': BREATH,
  'relax-478': BREATH,
  'sigh-breath': BREATH,
  'extended-exhale': BREATH,
  'triangle-breath': BREATH,
  'seated-side-bend': { frames: both(CROSS_LEGGED, 2), contacts: [['pelvis'], ['pelvis']] },
  butterfly: {
    frames: SOLES_TOGETHER.map((legs) => ({ ...legs, ...HANDS_ON_KNEES, lShX: 55, rShX: 55, lEl: 40, rEl: 40 })),
    // feet rest on their outer edges
    contacts: [['pelvis', 'lHeel', 'rHeel'], ['pelvis', 'lHeel', 'rHeel']],
    reach: [[...ON_FEET, SOLES], [...ON_FEET, SOLES]],
  },
  'straddle-side': { frames: both({ lHip: 50, rHip: 50, lHipX: 45, rHipX: 45 }, 2), contacts: [['pelvis', 'lHeel', 'rHeel'], ['pelvis', 'lHeel', 'rHeel']] },

  // front view: arms in front of the body, not through it
  'open-hug': {
    frames: [{ lShX: -15, rShX: -15 }, HUG],
    reach: [null, [{ hand: 'L', to: 'R_UpperArm', d: 8 }, { hand: 'R', to: 'L_UpperArm', d: 10 }]],
  },
  'band-pull-apart': { frames: [{ lSh: 90, rSh: 90, lShX: 85, rShX: 85, lEl: 0, rEl: 0 }, { lShX: -5, rShX: -5 }] },
  'sumo-squat': { frames: both(PRAYER, 2), reach: both(PALMS, 2) },
  'lateral-lunge': { frames: both(PRAYER, 2), reach: both(PALMS, 2) },
  'band-walk': { frames: both(PRAYER, 2), reach: both(PALMS, 2) },
  'cross-shoulder': {
    frames: [null, { rSh: 90, rShX: 132, rEl: 0, lSh: 30, lShX: 70, lEl: 100, lShTw: -90 }],
    reach: [null, [{ hand: 'L', to: 'R_Forearm', d: 7 }]],
  },
  'triceps-stretch': {
    frames: [null, { rSh: 172, rEl: 150, rShTw: 90, lSh: 160, lEl: 90, lShTw: 90 }],
    reach: [null, [{ hand: 'L', to: 'R_Forearm', d: 6 }]],
  },
  // overhand grip from the start (arm turned in), so the hands travel straight
  // up the front of the body instead of swinging out to the sides
  'db-upright-row': {
    replace: [ROW_LOW, ROW_MID, ROW_TOP, ROW_MID],
  },
  // hips off the floor throughout; the elbows bend straight back
  'floor-dips': {
    frames: [{ torso: -22, lSh: -22, rSh: -22 }, { torso: -38, lSh: -62, rSh: -62, lEl: 48, rEl: 48 }],
  },
  // the hips sink toward the floor and lift again; hand and feet stay put
  'side-plank-dips': { frames: [null, { lHip: 16, rHip: -16 }] },
  // standing on the right foot only: body and raised leg form one long line
  'single-leg-deadlift': { frames: [null, { torso: 94, rHip: 92, lHip: -6, lSh: 92, rSh: 92 }] },
  'hip-hinge': { frames: [HANDS_ON_HIPS, { ...HANDS_ON_HIPS, torso: 70, lHip: 90, rHip: 90, lKnee: 22, rKnee: 22 }] },
  // knees wide, palms together at the chest with the elbows inside the knees
  garland: { frames: [null, { lHipX: 35, rHipX: 35, lHipTw: 30, rHipTw: 30, lSh: 35, rSh: 35, lEl: 110, rEl: 110, lShX: 15, rShX: 15 }], reach: [null, PALMS] },
  // hands on the low back (the heels are out of reach of this trunk's arch)
  // thighs upright with the hips over the knees, toes tucked; hands on the low back
  // starts kneeling tall (weight over the knees), toes tucked throughout
  camel: {
    frames: [{ lAnk: 50, rAnk: 50 }, { ...HANDS_ON_HIPS, lSh: -25, rSh: -25, lAnk: 50, rAnk: 50, rot: -6 }],
    contacts: [['rKnee', 'lKnee', 'rToe', 'lToe'], ['rKnee', 'lKnee', 'rToe', 'lToe']],
  },
  // a clearly rounded back (cat) and a clearly dipped one (cow)
  'cat-cow': { frames: [{ spine: 38, head: 32 }, { spine: -30, head: -32 }] },
  // sole against the standing thigh, palms together overhead
  tree: { reach: [null, [{ hand: 'L', from: 'L_Foot', to: 'R_Thigh', d: 30 }, ...PALMS]] },
  // fold with fingertips by the feet, then a flat back with hands on the shins
  'half-lift': {
    reach: [
      [{ hand: 'L', to: 'L_Foot', d: 12 }, { hand: 'R', to: 'R_Foot', d: 12 }],
      [{ hand: 'L', to: 'L_Calf', d: 24 }, { hand: 'R', to: 'R_Calf', d: 24 }],
    ],
    // flat back, gaze forward, a soft bend in the knees
    frames: [null, { spine: -8, head: -28, lKnee: 14, rKnee: 14 }],
  },
  'happy-baby': { frames: [ARMS_DOWN, null], touch: [HANDS, null], reach: [null, ON_FEET] },
  'rolling-ball': { reach: both(ON_SHINS, 2) },
  dancer: { reach: [null, [{ hand: 'R', to: 'R_Foot', d: 7 }]] },
  'quad-stretch': { reach: [null, [{ hand: 'R', to: 'R_Foot', d: 7 }]] },

  // hands behind the head: elbows out to the sides
  'good-morning': { frames: both(HANDS_BEHIND_HEAD, 2), reach: both(ON_HEAD, 2) },
  // shoulders curl off the floor; only the low back and pelvis stay down
  // the straight leg hovers well off the floor; only the back and seat touch
  bicycle: {
    frames: [{ ...HANDS_BEHIND_HEAD, twist: -28, lHip: 42 }, { ...HANDS_BEHIND_HEAD, twist: 28, rHip: 42 }],
    contacts: [['pelvis'], ['pelvis']],
    reach: both(ON_HEAD, 2),
  },

  // lying down: arms rest on the floor
  savasana: { frames: [ARMS_DOWN, ARMS_DOWN], touch: hands(2) },
  'glute-bridge': { frames: [ARMS_DOWN, null], touch: hands(2) },
  'bridge-pose': { frames: [ARMS_DOWN, null], touch: hands(2) },
  'band-bridge': { frames: [ARMS_DOWN, null], touch: hands(2) },
  'single-leg-bridge': { frames: [ARMS_DOWN, null], touch: hands(2) },
  'shoulder-bridge': { touch: hands(2) },
  'bridge-march': { touch: hands(2) },
  'knees-chest': { frames: [ARMS_DOWN, null], touch: [HANDS, null] },
  // right ankle rests on the left knee; hands draw the left thigh in
  'figure-four': {
    frames: [ARMS_DOWN, { rHipTw: 45, lSh: 60, rSh: 60, lEl: 40, rEl: 40 }],
    touch: [HANDS, null],
    reach: [null, [
      { hand: 'L', to: 'L_Thigh', d: 30 }, { hand: 'R', to: 'L_Thigh', d: 30 },
      { hand: 'R', from: 'R_Foot', to: 'L_Calf', d: 9 },
    ]],
  },
  'legs-up': { frames: [ARMS_DOWN, ARMS_DOWN], touch: hands(2) },
  'leg-lifts': { frames: both(ARMS_DOWN, 2), touch: hands(2) },
  'flutter-kicks': { frames: both(ARMS_DOWN, 2), touch: hands(2) },
  'leg-circles': { frames: both(ARMS_DOWN, 5), touch: hands(5) },
  'toe-taps': { frames: both(ARMS_DOWN, 4), touch: hands(4) },
  'reverse-crunch': { frames: [ARMS_DOWN, { ...ARMS_DOWN, lSh: -14, rSh: -14 }], touch: hands(2) },
  'hollow-hold': { frames: [ARMS_DOWN, null], touch: [HANDS, null] },
  crunch: { touch: [HANDS, null] },
  'roll-up': { touch: [HANDS, null, null, null] },
  'db-floor-press': { touch: [['lElbow', 'rElbow'], null] },
  // chest, arms and legs all lift clear of the mat
  locust: { frames: [{ lShX: 10, rShX: 10 }, { spine: -30, head: -8, lSh: -20, rSh: -20, lHip: -16, rHip: -16 }], touch: [HANDS, null] },
  // straight arms, chest forward and open, thighs off the floor on the tops of the feet
  'up-dog': { frames: [null, { torso: 66, spine: -45, head: -18 }] },
  superman: { touch: [HANDS, null] },
  // chest higher, arms straighter, hands flat under the shoulders
  cobra: { frames: [null, { spine: -60, head: -14, lSh: -12, rSh: -12, lEl: 80, rEl: 80, lWr: 35, rWr: 35 }], touch: [HANDS, HANDS] },
  sphinx: { touch: [HANDS, ['lHand', 'rHand', 'lElbow', 'rElbow']], frames: [null, { lWr: -15, rWr: -15 }] },

  // all fours and folds
  child: {
    // start sitting tall on the heels, arms by the sides, then fold forward
    frames: [{ rot: 0, torso: 0, spine: 0, head: 0, lSh: 4, rSh: 4, lEl: 6, rEl: 6, lWr: 0, rWr: 0, lHip: 92, rHip: 92, lKnee: 152, rKnee: 152, lHipX: 8, rHipX: 8, lAnk: 85, rAnk: 85 }, { lSh: 178, rSh: 178, lEl: 0, rEl: 0, lWr: 0, rWr: 0, lHip: 152, rHip: 152, lKnee: 150, rKnee: 150, lHipX: 14, rHipX: 14, lAnk: 85, rAnk: 85 }],
    contacts: [['rKnee', 'rToe'], ['lHand', 'rHand', 'rKnee', 'rToe']],
  },
  puppy: { frames: [null, { lSh: 188, rSh: 188, lEl: 0, rEl: 0, lWr: 0, rWr: 0 }] },
  dolphin: { frames: [{ lSh: 90, rSh: 90, lEl: 90, rEl: 90, lWr: 0, rWr: 0, lHip: 90, rHip: 90 }, null] },
  // Pigeon, from all fours: the right shin comes forward across the mat (hip
  // turned out, knee bent), the left leg lies long behind on the top of the
  // foot, hips sink to the floor, hands on the floor either side, chest
  // forward. The torso leans forward enough that the back leg's hip
  // extension stays within what a hip can do.
  // Jogging in place: one foot comes back down to the floor before the other
  // leaves it. Going straight from one raised leg to the other passed through
  // both knees half bent, so the whole body dipped 18 cm mid-step.
  'high-knees': {
    spline: true,
    replace: [
      { rHip: 90, rKnee: 95, lSh: 50, rSh: -35, lEl: 80, rEl: 80, lAnk: 20 },
      { lSh: 8, rSh: 8, lEl: 80, rEl: 80, lAnk: 6, rAnk: 6 },
      { lHip: 90, lKnee: 95, rSh: 50, lSh: -35, lEl: 80, rEl: 80, rAnk: 20 },
      { lSh: 8, rSh: 8, lEl: 80, rEl: 80, lAnk: 6, rAnk: 6 },
    ],
  },
  'butt-kicks': {
    spline: true,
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
      // right knee draws forward toward the right wrist, back knee stays down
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
    frames,
    // a null entry keeps the move's own contacts for that keyframe
    contacts: f.contacts
      ? f.contacts.map((c, i) => c ?? (f.replace ? null : anim.contacts?.[i] ?? null))
      : f.replace ? undefined : anim.contacts,
    touch: f.touch,
    reach: f.reach,
    hop: f.hop,
    spline: f.spline ?? anim.spline,
  }
  fixed.set(anim, out)
  return out
}
