import { SETTLED3D } from '../../data/settled3d'
import { for3D } from '../../data/poses3d'
import * as THREE from 'three'
import {
  AnchorName,
  ContactName,
  contactOf,
  NEUTRAL,
  Pose,
  Pt,
  Rig,
  solve,
  View,
  PoseInput,
  ease,
} from '../skeleton'
import { Anim, breathLevel, compile, Compiled, poseAt } from '../anim'
import { boneDQs, BoneDQ, dqsVertex } from './dqs'

/**
 * Drives a rigged, skinned human (3ds Max Biped skeleton, as used by the
 * Microsoft Rocketbox avatars) from the app's existing 2D pose data.
 *
 * The 2D forward kinematics already give us the direction of every body
 * segment for any pose. Moves are planar (side view = sagittal plane,
 * front view = frontal plane), so each bone only needs to turn by the change
 * in its segment's angle relative to the app's NEUTRAL pose:
 *
 *   boneWorld = Rz(-(θ_pose - θ_neutral)) · boneWorld_neutral
 *
 * That needs no per-bone axis conventions, never hits twist singularities and
 * works for any rig whose neutral stance matches NEUTRAL (arms down, legs
 * straight, feet flat). Grounding and floor contacts are then re-solved in 3D
 * against the actual skinned mesh, because the model's limb lengths differ a
 * little from the 2D mannequin.
 */

type Seg =
  | 'Pelvis' | 'Spine' | 'Spine1' | 'Spine2' | 'Neck' | 'Head'
  | `${'L' | 'R'}_${'UpperArm' | 'Forearm' | 'Hand' | 'Thigh' | 'Calf' | 'Foot'}`

const ORDER: Seg[] = [
  'Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_UpperArm', 'R_Forearm', 'R_Hand',
  'L_Thigh', 'L_Calf', 'L_Foot', 'R_Thigh', 'R_Calf', 'R_Foot',
]
const TORSO: Seg[] = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head']
const LEGS: Seg[] = ['L_Thigh', 'L_Calf', 'L_Foot', 'R_Thigh', 'R_Calf', 'R_Foot']

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// ---------------------------------------------------------------- mirroring
const PAIRS: [keyof Pose, keyof Pose][] = [
  ['lSh', 'rSh'], ['lEl', 'rEl'], ['lWr', 'rWr'], ['lHip', 'rHip'], ['lKnee', 'rKnee'], ['lAnk', 'rAnk'],
  ['lShX', 'rShX'], ['lHipX', 'rHipX'], ['lShTw', 'rShTw'], ['lHipTw', 'rHipTw'], ['lPr', 'rPr'],
]
const swapLR = <T extends string>(n: T): T =>
  (n[0] === 'l' && n[1] === n[1].toUpperCase() ? 'r' + n.slice(1) : n[0] === 'r' && n[1] === n[1].toUpperCase() ? 'l' + n.slice(1) : n) as T

function mirrorFrame(f: PoseInput, view: View): PoseInput {
  const o: PoseInput = { ...f }
  for (const [a, b] of PAIRS) {
    delete o[a]
    delete o[b]
    if (f[b] !== undefined) o[a] = f[b]
    if (f[a] !== undefined) o[b] = f[a]
  }
  const neg: (keyof Pose)[] = view === 'front' ? ['torso', 'spine', 'head', 'rot', 'twist', 'headTw'] : ['twist', 'headTw', 'tilt', 'bendX']
  for (const k of neg) if (f[k] !== undefined) o[k] = -f[k]!
  return o
}

const mirrored = new WeakMap<Anim, Anim>()
/** The same move done on the other side. */
export const mirrorPose = (p: Pose, view: View) => mirrorFrame(p, view) as Pose

export function mirrorAnim(a: Anim): Anim {
  const hit = mirrored.get(a)
  if (hit) return hit
  const m: Anim = {
    ...a,
    anchor: swapLR(a.anchor),
    frames: a.frames.map((f) => mirrorFrame(f, a.view)),
    contacts: a.contacts?.map((c) => c?.map(swapLR)),
  }
  mirrored.set(a, m)
  return m
}

const TAU = Math.PI * 2
const DEG = Math.PI / 180
/** Relaxed collarbone drop from the model's T-pose, released as the arms go overhead. */
const CLAV_DROP = 0.16
const wrap = (a: number) => {
  a = (a + Math.PI) % TAU
  if (a < 0) a += TAU
  return a - Math.PI
}
/** Angle of a→b measured from "up" toward +x (2D rig uses SVG y-down). */
const ang = (a: Pt, b: Pt) => Math.atan2(b.x - a.x, -(b.y - a.y))

function segAngles(rig: Rig): Record<Seg, number> {
  const T = ang(rig.pelvis, rig.mid)
  const Tu = ang(rig.mid, rig.neck)
  const H = ang(rig.neck, rig.head)
  const out = {
    Pelvis: T,
    Spine: T + wrap(Tu - T) * 0.15,
    Spine1: T + wrap(Tu - T) * 0.55,
    Spine2: Tu,
    Neck: Tu + wrap(H - Tu) * 0.45,
    Head: H,
  } as Record<Seg, number>
  for (const s of ['l', 'r'] as const) {
    const S = s === 'l' ? 'L' : 'R'
    const side = rig[s]
    out[`${S}_UpperArm`] = ang(side.upper.a, side.upper.b)
    out[`${S}_Forearm`] = ang(side.fore.a, side.fore.b)
    out[`${S}_Hand`] = ang(side.hand.a, side.hand.b)
    out[`${S}_Thigh`] = ang(side.thigh.a, side.thigh.b)
    out[`${S}_Calf`] = ang(side.shin.a, side.shin.b)
    out[`${S}_Foot`] = ang(side.foot.a, side.foot.b)
  }
  return out
}

const ANCHOR_BONE: Record<AnchorName, string> = {
  pelvis: 'Pelvis', neck: 'Neck', head: 'Head',
  lFoot: 'L_Foot', rFoot: 'R_Foot', lHand: 'L_Hand', rHand: 'R_Hand',
  lKnee: 'L_Calf', rKnee: 'R_Calf', lToe: 'L_Toe0', rToe: 'R_Toe0',
}

const Z = new THREE.Vector3(0, 0, 1)
const _q = new THREE.Quaternion()
const _p = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const _p2 = new THREE.Quaternion()
const _v = new THREE.Vector3()
const _w = new THREE.Vector3()

interface ViewState {
  view: View
  yaw: number
  neutral: Map<Seg, THREE.Quaternion>
  theta0: Record<Seg, number>
  /** Hand direction and palm normal (world) in the neutral stance. */
  hand: Record<'L' | 'R', { d: THREE.Vector3; p: THREE.Vector3 }>
  /** Relaxed collarbone local rotations, restored before every pose. */
  clav: Record<'L' | 'R', THREE.Quaternion>
}

const PIN_N = 48
const PIN_PARTS: ContactName[] = ['lHeel', 'rHeel', 'lToe', 'rToe', 'lHand', 'rHand', 'lKnee', 'rKnee', 'pelvis']
const PIN_WEIGHT: Partial<Record<ContactName, number>> = {
  lHeel: 1, rHeel: 1, lToe: 1, rToe: 1, lKnee: 1, rKnee: 1, pelvis: 1.5, lHand: 0.3, rHand: 0.3,
}
interface Pins {
  loop: boolean
  n: number
  /** Body shift over the floor per sample, x and z. */
  drift: number[][]
  /** Per sample, body rotation (deg) keeping shared contacts on the floor between keyframes. */
  rot: number[] | null
  /** Per sample, how far a planted hand or foot must reach to stay put. */
  reach: Record<'lHand' | 'rHand' | 'lFoot' | 'rFoot', (THREE.Vector3 | undefined)[]>
}

/** Linear interpolation in a per-sample table (48 per cycle). */
function sampleAt(x: number[], u: number, loop: boolean) {
  const f = u * PIN_N
  const i0 = Math.min(x.length - 1, Math.floor(f))
  const i1 = loop ? (i0 + 1) % x.length : Math.min(x.length - 1, i0 + 1)
  const a = f - Math.floor(f)
  return x[i0] * (1 - a) + x[i1] * a
}

/** Moves where the hands hold something. */
const gripsWith = (anim: Anim) =>
  anim.props === 'dumbbells' ||
  anim.props === 'goblet' ||
  (Array.isArray(anim.band) && anim.band.some(([p, q]) => /Hand$/.test(p) || /Hand$/.test(q)))

export class Driver {
  readonly root: THREE.Object3D
  readonly meshes: THREE.SkinnedMesh[] = []
  private bones = new Map<string, THREE.Bone>()
  private rest = new Map<THREE.Bone, { q: THREE.Quaternion; p: THREE.Vector3 }>()
  /** Vertex ids (mesh index, vertex index) per body part, for floor contacts. */
  readonly parts = new Map<ContactName, [number, number][]>()
  /** Every n-th vertex, for finding the lowest point fast. */
  readonly sample: [number, number][] = []
  /** Sampled head vertices, kept apart: hair and scalp give a little against the floor. */
  readonly headSample: [number, number][] = []
  /** How far the back of the head may press into the floor (cm): hair, a bun, soft tissue. */
  readonly headSink: number
  private views = new Map<View, ViewState>()
  private cur: ViewState | null = null
  private compiled = new WeakMap<Anim, Compiled>()
  private dq: BoneDQ[] = []
  /** Height of the surface the figure stands on. */
  floorY = 0

  /** Character key, for poses baked against this body (src/data/settled3d.ts). */
  readonly key: string

  constructor(model: THREE.Object3D, key = '') {
    this.key = key
    this.headSink = 4
    this.root = new THREE.Group()
    this.root.add(model)
    model.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        const b = o as THREE.Bone
        this.bones.set(b.name.replace(/^Bip01_?/, '') || 'Bip01', b)
        this.rest.set(b, { q: b.quaternion.clone(), p: b.position.clone() })
      }
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
        const m = o as THREE.SkinnedMesh
        m.frustumCulled = false
        this.meshes.push(m)
      }
    })
    this.indexParts()
  }

  bone(n: string) {
    const b = this.bones.get(n)
    if (!b) throw new Error('missing bone ' + n)
    return b
  }

  private indexParts() {
    const headSet = new Set<THREE.Object3D>()
    this.bone('Head').traverse((o) => headSet.add(o))
    const name = (b: THREE.Object3D) => (headSet.has(b) ? 'Head' : b.name.replace(/^Bip01_?/, ''))
    const add = (k: ContactName, id: [number, number]) => {
      if (!this.parts.has(k)) this.parts.set(k, [])
      this.parts.get(k)!.push(id)
    }
    const bindPos = (m: THREE.SkinnedMesh, bn: string) => {
      const i = m.skeleton.bones.indexOf(this.bone(bn))
      return new THREE.Vector3().setFromMatrixPosition(m.skeleton.boneInverses[i].clone().invert())
    }
    this.meshes.forEach((m, mi) => {
      // hair (alpha-tested cards) is soft: it doesn't hold the body off the floor
      if ((m.material as THREE.Material).alphaTest > 0) return
      const g = m.geometry
      const si = g.attributes.skinIndex
      const sw = g.attributes.skinWeight
      const pos = g.attributes.position
      const elbows = { L: bindPos(m, 'L_Forearm'), R: bindPos(m, 'R_Forearm') }
      const knees = { L: bindPos(m, 'L_Calf'), R: bindPos(m, 'R_Calf') }
      for (let i = 0; i < pos.count; i++) {
        let best = 0
        for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k
        const n = name(m.skeleton.bones[si.getComponent(i, best)])
        if (i % 3 === 0) (n === 'Head' ? this.headSample : this.sample).push([mi, i])
        const p = _v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix)
        const id: [number, number] = [mi, i]
        if (n === 'Head') add('head', id)
        else if (n === 'Spine2' || n === 'Neck') add('back', id)
        else if (n === 'Spine1') add('mid', id)
        else if (n === 'Pelvis' || n === 'Spine') add('pelvis', id)
        for (const S of ['L', 'R'] as const) {
          const s = S.toLowerCase() as 'l' | 'r'
          if ((n === `${S}_UpperArm` || n === `${S}_Forearm`) && p.distanceTo(elbows[S]) < 9) add(`${s}Elbow` as ContactName, id)
          if (n.startsWith(`${S}_Hand`) || n.startsWith(`${S}_Finger`)) add(`${s}Hand` as ContactName, id)
          if ((n === `${S}_Thigh` || n === `${S}_Calf`) && p.distanceTo(knees[S]) < 10) add(`${s}Knee` as ContactName, id)
          if (n === `${S}_Foot`) add(`${s}Heel` as ContactName, id)
          if (n === `${S}_Toe0`) add(`${s}Toe` as ContactName, id)
        }
      }
    })
  }

  private resetBones() {
    for (const [b, r] of this.rest) {
      b.quaternion.copy(r.q)
      b.position.copy(r.p)
    }
    this.root.position.set(0, 0, 0)
  }

  /** Bake the rig's "NEUTRAL" stance for a view: facing +x (side) or +z (front), arms by the sides. */
  private viewState(view: View): ViewState {
    const hit = this.views.get(view)
    if (hit) return hit
    this.resetBones()
    this.root.rotation.set(0, 0, 0)
    this.root.updateMatrixWorld(true)
    const head = this.bone('Head').getWorldPosition(new THREE.Vector3())
    const nose = this.bone('MNose').getWorldPosition(new THREE.Vector3())
    const f = nose.sub(head)
    const phi = Math.atan2(f.x, f.z)
    const yaw = (view === 'side' ? Math.PI / 2 : 0) - phi
    this.root.rotation.y = yaw
    this.root.updateMatrixWorld(true)

    // T-poses are modelled with the shoulders shrugged a little. Drop the
    // collarbones to a relaxed height before hanging the arms.
    for (const S of ['L', 'R'] as const) {
      const clav = this.bone(`${S}_Clavicle`)
      const a = clav.getWorldPosition(new THREE.Vector3())
      const d = this.bone(`${S}_UpperArm`).getWorldPosition(new THREE.Vector3()).sub(a).normalize()
      const axis = d.clone().cross(new THREE.Vector3(0, 1, 0)).normalize()
      this.setWorldQuat(clav, _q.setFromAxisAngle(axis, -CLAV_DROP).multiply(clav.getWorldQuaternion(_p)).clone())
    }
    // Lower the T-pose arms to hang by the sides with a little daylight.
    for (const S of ['L', 'R'] as const) {
      const up = this.bone(`${S}_UpperArm`)
      const fore = this.bone(`${S}_Forearm`)
      const a = up.getWorldPosition(new THREE.Vector3())
      const b = fore.getWorldPosition(new THREE.Vector3())
      const d = b.sub(a).normalize()
      const out = new THREE.Vector3(d.x, 0, d.z).normalize()
      const target = new THREE.Vector3(0, -1, 0).addScaledVector(out, Math.tan((9 * Math.PI) / 180)).normalize()
      this.setWorldQuat(up, _q.setFromUnitVectors(d, target).multiply(up.getWorldQuaternion(_p)).clone())
      // Relax the hand so the palm faces the thigh.
      const hand = this.bone(`${S}_Hand`)
      hand.rotateX(S === 'L' ? -0.15 : 0.15)
    }
    this.root.updateMatrixWorld(true)
    const neutral = new Map<Seg, THREE.Quaternion>()
    for (const s of ORDER) neutral.set(s, this.bone(s).getWorldQuaternion(new THREE.Quaternion()))
    const hand = {} as ViewState['hand']
    for (const S of ['L', 'R'] as const) {
      const h = this.bone(`${S}_Hand`).getWorldPosition(new THREE.Vector3())
      const mid = this.bone(`${S}_Finger2`).getWorldPosition(new THREE.Vector3())
      const thumb = this.bone(`${S}_Finger0`).getWorldPosition(new THREE.Vector3())
      const d = mid.sub(h).normalize()
      const t = thumb.sub(h)
      t.addScaledVector(d, -t.dot(d)).normalize()
      // palm faces the body: thumb × fingers on the right hand, mirrored on the left
      const p = S === 'R' ? t.clone().cross(d) : d.clone().cross(t)
      hand[S] = { d, p: p.normalize() }
    }
    const clav = {
      L: this.bone('L_Clavicle').quaternion.clone(),
      R: this.bone('R_Clavicle').quaternion.clone(),
    }
    const st: ViewState = { view, yaw, neutral, theta0: segAngles(solve(NEUTRAL, view)), hand, clav }
    // remember the lowered-arm locals as the new rest for unposed children (hands, fingers)
    this.views.set(view, st)
    return st
  }

  private setWorldQuat(b: THREE.Object3D, qw: THREE.Quaternion) {
    b.parent!.getWorldQuaternion(_p)
    b.quaternion.copy(_p.invert().multiply(qw))
    b.updateMatrixWorld(true)
  }

  /** Pose the skeleton (no grounding). */
  pose(p: Pose, view: View, breath = 0) {
    if (this.cur?.view !== view) {
      this.cur = this.viewState(view)
    }
    const st = this.cur
    // tilt: lean out of the move's plane (world x is in-plane horizontal in both views)
    this.root.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), (view === 'side' ? -1 : 1) * p.tilt * DEG)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), st.yaw))
    this.root.position.set(0, 0, 0)
    this.root.updateMatrixWorld(true)
    // Knees and elbows only hinge one way: never hyperextend past straight in either view.
    if (p.lKnee < 0 || p.rKnee < 0 || p.lEl < 0 || p.rEl < 0) {
      p = {
        ...p,
        lKnee: Math.max(0, p.lKnee),
        rKnee: Math.max(0, p.rKnee),
        lEl: Math.max(0, p.lEl),
        rEl: Math.max(0, p.rEl),
      }
    }
    const th = segAngles(solve(p, view))
    // Deep hip flexion (child's pose, down dog, squats): tip the pelvis toward
    // the thighs, as a real pelvis does, so the hip skin is not folded 150°.
    if (view === 'side') {
      const hip = (p.lHip + p.rHip) / 2
      th.Pelvis -= ((Math.max(0, hip - 80) * 0.35) * Math.PI) / 180
    }
    const turn = (s: Seg) => _q.setFromAxisAngle(Z, -wrap(th[s] - st.theta0[s]))
    const plane = (s: Seg) => {
      turn(s).multiply(st.neutral.get(s)!)
      this.setWorldQuat(this.bone(s), _q)
    }
    TORSO.forEach(plane)
    for (const S of ['L', 'R'] as const) this.bone(`${S}_Clavicle`).quaternion.copy(st.clav[S])
    this.root.updateMatrixWorld(true)

    // Shoulders: 2-DOF scapulohumeral rhythm (elevation/depression + protraction/retraction)
    // so the shoulder girdle moves naturally with the arms (arm circles, raises, rows, presses),
    // plus subtle clavicle rise during hold breathing.
    const spine2 = this.bone('Spine2').getWorldPosition(new THREE.Vector3())
    const bodyUp = this.bone('Neck').getWorldPosition(new THREE.Vector3()).sub(spine2).normalize()
    const F0 = view === 'side' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)
    const chestFwd = F0.clone().applyQuaternion(turn('Spine2'))
    for (const S of ['L', 'R'] as const) {
      const sh = S === 'L' ? p.lSh : p.rSh
      const shX = S === 'L' ? p.lShX : p.rShX
      const clav = this.bone(`${S}_Clavicle`)
      const a = clav.getWorldPosition(new THREE.Vector3())
      const d = this.bone(`${S}_UpperArm`).getWorldPosition(new THREE.Vector3()).sub(a).normalize()
      // Effective elevation angle above neutral hanging arm (works in both front and side views)
      const elevAng = view === 'front' ? sh : Math.max(sh, shX)
      const lift =
        smooth(20, 175, elevAng) * (0.36 + CLAV_DROP) -
        smooth(35, -35, elevAng) * 0.07 +
        breath * 0.035
      // Protraction (+ toward chestFwd) / Retraction (- squeezing shoulder blades back)
      let proAng = 0
      if (view === 'front') {
        proAng = shX
      } else {
        const fwdReach = Math.sin((Math.max(-60, Math.min(180, sh)) * Math.PI) / 180)
        const wideAbduct = smooth(30, 80, shX)
        proAng = sh < -5 ? sh * 0.7 : fwdReach * 28 * (1 - wideAbduct) - wideAbduct * 28
      }
      const pro = Math.max(-1, Math.min(1, proAng / 45)) * 0.24
      let qClav = clav.getWorldQuaternion(_p2).clone()
      if (Math.abs(lift) > 1e-4) {
        const axisElev = d.clone().cross(bodyUp)
        if (axisElev.lengthSq() > 1e-6) {
          axisElev.normalize()
          qClav.premultiply(_q2.setFromAxisAngle(axisElev, lift))
        }
      }
      if (Math.abs(pro) > 1e-4) {
        const axisPro = d.clone().cross(chestFwd)
        if (axisPro.lengthSq() > 1e-6) {
          axisPro.normalize()
          qClav.premultiply(_q2.setFromAxisAngle(axisPro, pro))
        }
      }
      this.setWorldQuat(clav, qClav)
    }

    const shoulderRight = this.bone('R_UpperArm').getWorldPosition(new THREE.Vector3())
      .sub(this.bone('L_UpperArm').getWorldPosition(new THREE.Vector3())).normalize()
    for (const S of ['L', 'R'] as const) {
      plane(`${S}_UpperArm`)
      plane(`${S}_Forearm`)
      this.poseHand(S, S === 'L' ? p.lWr : p.rWr, turn(`${S}_Hand`).clone(), st, S === 'L' ? p.lPr : p.rPr)
      const s = S === 'L' ? 'l' : 'r'
      // Overhead arms naturally externally rotate to clear the shoulder joint
      // and reduce deltoid pinching, unless explicit twist already positions the arm.
      const sh = p[`${s}Sh`]
      const shTw = p[`${s}ShTw`]
      const autoTw = smooth(110, 175, sh) * 18 * (1 - smooth(25, 65, Math.abs(shTw)))
      this.limbExtra(S, 'arm', p[`${s}ShX`], shTw + autoTw, view === 'side' ? shoulderRight : chestFwd, view)
    }
    if (p.twist || p.headTw) this.twistUpper(p.twist, p.headTw)
    if (p.bendX) {
      // Recompute the chest frame after twistUpper so combined twist + bendX bends cleanly.
      const rNow = this.bone('R_UpperArm').getWorldPosition(new THREE.Vector3())
        .sub(this.bone('L_UpperArm').getWorldPosition(new THREE.Vector3())).normalize()
      const uNow = this.bone('Neck').getWorldPosition(new THREE.Vector3())
        .sub(this.bone('Spine2').getWorldPosition(new THREE.Vector3())).normalize()
      const fNow = new THREE.Vector3().crossVectors(uNow, rNow).normalize()
      this.bendUpper((view === 'side' ? fNow : rNow).clone().multiplyScalar(-1), p.bendX)
    }

    LEGS.forEach(plane)
    if (view === 'front') for (const S of ['L', 'R'] as const) this.kneeFacing(S, turn(`${S}_Thigh`).clone(), F0)
    const pelvisFwd = F0.clone().applyQuaternion(turn('Pelvis'))
    const hipRight = this.bone('R_Thigh').getWorldPosition(new THREE.Vector3())
      .sub(this.bone('L_Thigh').getWorldPosition(new THREE.Vector3())).normalize()
    for (const S of ['L', 'R'] as const) {
      const s = S === 'L' ? 'l' : 'r'
      this.limbExtra(S, 'leg', p[`${s}HipX`], p[`${s}HipTw`], view === 'side' ? hipRight : pelvisFwd, view)
    }
    this.skin()
  }

  /**
   * A knee only hinges one way. In front view the 2D data bends the knee in the
   * frontal plane (warrior II, goddess, tree), which a real leg does by turning
   * out at the hip. Turn the thigh about its own axis so the kneecap faces
   * away from the shin, and the shin and foot with it, so the toes follow the
   * knee instead of facing the camera.
   */
  private kneeFacing(S: 'L' | 'R', thighTurn: THREE.Quaternion, F0: THREE.Vector3) {
    const hip = this.bone(`${S}_Thigh`).getWorldPosition(new THREE.Vector3())
    const knee = this.bone(`${S}_Calf`).getWorldPosition(new THREE.Vector3())
    const ankle = this.bone(`${S}_Foot`).getWorldPosition(new THREE.Vector3())
    const dt = knee.clone().sub(hip).normalize()
    const ds = ankle.clone().sub(knee).normalize()
    const target = ds.clone().addScaledVector(dt, -ds.dot(dt)).multiplyScalar(-1)
    // Smoothly turn the leg out as the knee begins to bend (avoids a 1-frame snap
    // while reaching full turnout well before deep flexion).
    const w = smooth(0.01, 0.55, target.length())
    if (w <= 0) return
    target.normalize()
    const cap = F0.clone().applyQuaternion(thighTurn)
    cap.addScaledVector(dt, -cap.dot(dt)).normalize()
    const phi = Math.atan2(new THREE.Vector3().crossVectors(cap, target).dot(dt), cap.dot(target)) * w
    const names = [`${S}_Thigh`, `${S}_Calf`, `${S}_Foot`]
    const qs = names.map((n) => this.bone(n).getWorldQuaternion(new THREE.Quaternion()))
    names.forEach((n, i) => {
      const R = new THREE.Quaternion().setFromAxisAngle(i === 0 ? dt : ds, phi)
      this.setWorldQuat(this.bone(n), R.multiply(qs[i]))
    })
  }

  /**
   * Out-of-plane motion for a whole limb, about its root joint:
   *  x  - lift the limb out of the move's plane (side view: out to its own
   *       side; front view: forward), in degrees
   *  tw - twist about the limb's own axis, + = external rotation
   */
  private limbExtra(S: 'L' | 'R', kind: 'arm' | 'leg', x: number, tw: number, out: THREE.Vector3, view: View) {
    if (!x && !tw) return
    const chain = kind === 'arm'
      ? [`${S}_UpperArm`, `${S}_Forearm`, `${S}_Hand`]
      : [`${S}_Thigh`, `${S}_Calf`, `${S}_Foot`]
    const a = this.bone(chain[0]).getWorldPosition(new THREE.Vector3())
    const d = this.bone(chain[1]).getWorldPosition(new THREE.Vector3()).sub(a).normalize()
    const sgn = S === 'R' ? 1 : -1
    const R = new THREE.Quaternion()
    if (x) {
      const n = view === 'side' ? out.clone().multiplyScalar(sgn) : out
      const axis = d.clone().cross(n)
      if (axis.lengthSq() > 1e-6) R.setFromAxisAngle(axis.normalize(), x * DEG)
    }
    if (tw) R.multiply(new THREE.Quaternion().setFromAxisAngle(d, tw * sgn * DEG))
    this.rotateChain(chain, R)
  }

  private rotateChain(chain: string[], R: THREE.Quaternion) {
    const qs = chain.map((n) => this.bone(n).getWorldQuaternion(new THREE.Quaternion()))
    chain.forEach((n, i) => this.setWorldQuat(this.bone(n), R.clone().multiply(qs[i])))
  }

  /** Bend the trunk out of plane about `axis` (through the lumbar spine). */
  private bendUpper(axis: THREE.Vector3, deg: number) {
    const names = ['Spine1', 'Spine2', 'L_Clavicle', 'R_Clavicle', 'Neck', 'Head',
      'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_UpperArm', 'R_Forearm', 'R_Hand']
    const qs = names.map((n) => this.bone(n).getWorldQuaternion(new THREE.Quaternion()))
    const part = new THREE.Quaternion().setFromAxisAngle(axis, deg * 0.5 * DEG)
    const all = new THREE.Quaternion().setFromAxisAngle(axis, deg * DEG)
    // half at the lower back, the rest above it; the head stays near level
    const head = new THREE.Quaternion().setFromAxisAngle(axis, deg * 0.6 * DEG)
    names.forEach((n, i) => {
      const R = n === 'Spine1' ? part : n === 'Head' || n === 'Neck' ? head : all
      this.setWorldQuat(this.bone(n), R.clone().multiply(qs[i]))
    })
  }

  /** Turn the chest (and everything above it) about the spine; + = to the figure's left. */
  private twistUpper(twist: number, headTw: number) {
    const s1 = this.bone('Spine1').getWorldPosition(new THREE.Vector3())
    const up = this.bone('Neck').getWorldPosition(new THREE.Vector3()).sub(s1).normalize()
    const names = ['Spine1', 'Spine2', 'Neck', 'Head',
      'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_UpperArm', 'R_Forearm', 'R_Hand']
    const qs = names.map((n) => this.bone(n).getWorldQuaternion(new THREE.Quaternion()))
    const full = new THREE.Quaternion().setFromAxisAngle(up, twist * DEG)
    const half = new THREE.Quaternion().setFromAxisAngle(up, twist * 0.45 * DEG)
    const head = new THREE.Quaternion().setFromAxisAngle(up, (twist + headTw) * DEG)
    names.forEach((n, i) => {
      const R = n === 'Spine1' ? half : n === 'Head' ? head : n === 'Neck' ? full.clone().slerp(head, 0.4) : full
      this.setWorldQuat(this.bone(n), R.clone().multiply(qs[i]))
    })
  }

  /**
   * Hands: the 2D data only says how far the wrist bends. A hand that bends a
   * lot (flat on the floor, push-up, down dog) must turn palm-down, which in a
   * real arm comes from forearm rotation. Blend from the neutral palm-in hand
   * toward palm-facing-the-push as the wrist bends, splitting the twist
   * between forearm and wrist so neither skin region wrings.
   */
  private poseHand(S: 'L' | 'R', wr: number, qPlane: THREE.Quaternion, st: ViewState, pr = 0) {
    const fore = this.bone(`${S}_Forearm`)
    const hand = this.bone(`${S}_Hand`)
    const h = st.hand[S].d.clone().applyQuaternion(qPlane)
    const pPlane = st.hand[S].p.clone().applyQuaternion(qPlane)
    const f = hand.getWorldPosition(new THREE.Vector3()).sub(fore.getWorldPosition(new THREE.Vector3())).normalize()
    const pPush = f.clone().addScaledVector(h, -f.dot(h))
    const s = pPush.length() > 0.05 ? smooth(15, 70, Math.abs(wr)) : 0
    let phi = 0
    if (s > 0) {
      pPush.normalize()
      const p1 = pPlane.clone().multiplyScalar(1 - s).addScaledVector(pPush, s)
      p1.addScaledVector(h, -p1.dot(h)).normalize()
      phi = Math.atan2(new THREE.Vector3().crossVectors(pPlane, p1).dot(h), pPlane.dot(p1))
    }
    phi += ((S === 'L' ? 1 : -1) * pr * Math.PI) / 180
    if (phi !== 0) {
      _q2.setFromAxisAngle(f, phi * 0.5).multiply(fore.getWorldQuaternion(_p2))
      this.setWorldQuat(fore, _q2)
    }
    _q2.setFromAxisAngle(h, phi).multiply(qPlane).multiply(st.neutral.get(`${S}_Hand`)!)
    this.setWorldQuat(hand, _q2)
  }

  /** Refresh the per-bone dual quaternions after posing. */
  private skin() {
    this.root.updateMatrixWorld(true)
    this.meshes.forEach((m, i) => (this.dq[i] = boneDQs(m, this.dq[i])))
  }

  vtx(mi: number, i: number, out: THREE.Vector3) {
    return dqsVertex(this.meshes[mi], this.dq[mi], i, out)
  }

  minY(ids: [number, number][]) {
    let y = Infinity
    for (const [mi, i] of ids) y = Math.min(y, this.vtx(mi, i, _w).y)
    return y
  }

  /** Lowest point of the posed mesh. */
  lowest() {
    return Math.min(this.minY(this.sample), this.headLow())
  }

  /** Lowest point of the head, counting the give of hair only on the back of the head. */
  private headLow() {
    let y = Infinity
    const p = new THREE.Vector3()
    for (const [mi, i] of this.headSample) {
      const v = this.vtx(mi, i, _w)
      if (v.y < y) {
        y = v.y
        p.copy(v)
      }
    }
    const head = this.bone('Head').getWorldPosition(new THREE.Vector3())
    const face = this.bone('MNose').getWorldPosition(new THREE.Vector3()).sub(head)
    return p.sub(head).dot(face) < 0 ? y + this.headSink : y
  }

  /** Height of a body part's lowest point (the head counts its give against the floor). */
  partY(c: ContactName) {
    return c === 'head' ? this.headLow() : this.minY(this.parts.get(c) ?? [])
  }

  /** Re-level a keyframe so its declared floor contacts rest on the floor with this body's proportions. */
  private level(p: Pose, view: View, contacts: ContactName[]): Pose {
    if (
      view === 'front' &&
      Math.abs(p.torso) < 1 &&
      Math.abs(p.spine) < 1 &&
      PAIRS.every(([a, b]) => Math.abs(p[a] - p[b]) < 1) &&
      contacts.every((c) => contacts.includes(swapLR(c)))
    ) {
      return { ...p, rot: 0 }
    }
    const rig = solve(p, view)
    const pts = contacts.map((c) => contactOf(rig, c))
    let a = 0, b = 1, best = -1
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i].p.x - pts[j].p.x, pts[i].p.y - pts[j].p.y)
        if (d > best) { best = d; a = i; b = j }
      }
    const A = this.parts.get(contacts[a])
    const B = this.parts.get(contacts[b])
    if (!A || !B) return p
    const err = (d: number) => {
      this.pose({ ...p, rot: p.rot + d }, view)
      const ya = this.minY(A), yb = this.minY(B)
      const low = this.lowest()
      // both contacts level, and nothing else meaningfully below them
      return Math.abs(ya - yb) + Math.max(0, Math.min(ya, yb) - low - 1.5) * 2
    }
    let bestD = 0, bestE = err(0)
    for (let k = 1; k <= 60 && bestE > 0.4; k++) {
      for (const d of [k * 0.5, -k * 0.5]) {
        const e = err(d)
        if (e < bestE - 0.05) { bestE = e; bestD = d }
      }
    }
    return { ...p, rot: p.rot + bestD }
  }

  /** Compile a move for this body: re-level keyframes with ≥2 floor contacts. */
  compile(src: Anim): Compiled {
    const hit = this.compiled.get(src)
    if (hit) return hit
    const anim = for3D(src)
    const base = compile(anim)
    const baked = anim.id ? SETTLED3D[this.key]?.[anim.id] : undefined
    if (baked) {
      const out = { ...base, poses: base.poses.map((p, i) => ({ ...p, ...baked[i] })) }
      this.compiled.set(src, out)
      return out
    }
    const poses = base.poses.map((p, i) => {
      const c = anim.contacts?.[i]
      return c && c.length >= 2 ? this.level(p, anim.view, c) : p
    })
    const out = { ...base, poses }
    this.compiled.set(src, out)
    return out
  }

  /** Active declared floor-contact hands at normalized time u. */
  private floorHandsAt(c: Compiled, u: number, flip: boolean): Set<'L' | 'R'> {
    const out = new Set<'L' | 'R'>()
    const { contacts, touch, view, mode, closed, beats } = c.anim
    const n = c.poses.length
    if ((!contacts && !touch) || n === 0) return out
    const segs = mode === 'loop' && !closed ? n : Math.max(1, n - 1)
    const w = beats && beats.length === segs ? beats : new Array(segs).fill(1)
    const total = w.reduce((a, b) => a + b, 0) || 1
    let acc = 0, s = 0
    for (; s < segs - 1 && u > acc + w[s] / total; s++) acc += w[s] / total
    const idxs = n === 1 ? [0] : [s, (s + 1) % n]
    const grip = gripsWith(c.anim)
    for (const k of idxs) {
      const list = [...(contacts?.[k] ?? []), ...(touch?.[k] ?? [])]
      const pose = c.poses[k]
      const symArms = view === 'side' && Math.abs(pose.lSh - pose.rSh) < 10 && Math.abs(pose.lEl - pose.rEl) < 10
      for (const name of list) {
        if (name === 'lHand' || (!grip && name === 'lElbow')) {
          out.add(flip ? 'R' : 'L')
          if (symArms) out.add(flip ? 'L' : 'R')
        } else if (name === 'rHand' || (!grip && name === 'rElbow')) {
          out.add(flip ? 'L' : 'R')
          if (symArms) out.add(flip ? 'R' : 'L')
        }
      }
    }
    return out
  }

  /** Pose at time t, grounded on the floor and pinned at the move's anchor. */
  update(anim: Anim, t: number, tempo: number, flip = false, pin = true) {
    const c = this.compile(anim)
    const { view, anchor } = c.anim
    // (sampling the pins poses the body, so do it first)
    const pins = pin && c.poses.length > 1 ? this.pins(anim, flip) : null
    let p = poseAt(c, t, tempo)
    const u = anim.mode === 'loop' ? (((t % tempo) + tempo) % tempo) / tempo : Math.min(1, Math.max(0, t / tempo))
    const tip = pins ? pins.rot : this.sampleRot
    if (tip) p = { ...p, rot: p.rot + sampleAt(tip, u, anim.mode === 'loop') }
    if (flip) p = mirrorPose(p, view)
    this.pose(p, view, breathLevel(c.anim, t, tempo))
    const low = this.lowest()
    const a = this.bone(ANCHOR_BONE[flip ? swapLR(anchor) : anchor]).getWorldPosition(_v)
    this.root.position.set(-a.x, this.floorY - low, 0)
    this.root.updateMatrixWorld(true)
    const hop = c.anim.hop ?? anim.hop
    let hopped = false
    if (hop && anim.mode === 'loop') {
      for (const h of hop) {
        if (u > h.from && u < h.to) {
          this.root.position.y += h.h * Math.sin((Math.PI * (u - h.from)) / (h.to - h.from))
          hopped = true
        }
      }
      if (hopped) this.root.updateMatrixWorld(true)
    }
    if (pins) this.applyPins(pins, u)
    const floorHands = this.floorHandsAt(c, u, flip)
    this.grip(gripsWith(c.anim), floorHands)
    this.skin()
    if (this.plantHands(floorHands)) {
      this.skin()
      if (!hopped) {
        const low2 = this.lowest()
        if (Math.abs(low2 - this.floorY) > 0.2) {
          this.root.position.y += this.floorY - low2
          this.skin()
        }
      }
    }
    return p
  }

  private pinCache = new WeakMap<Anim, Map<boolean, Pins>>()

  /**
   * Keep planted hands and feet from sliding. The keyframes come from a 2D
   * side or front view, and a body of different proportions pinned at a single
   * anchor lets other contacts skate (hands in a push-up, the standing foot in
   * a march). Sample one cycle (or a hold's entry), then
   *  - shift the body over the floor so the parts on the floor move as little
   *    as possible (feet, knees and seat count most), and
   *  - reach each planted hand and foot back to where it was put down.
   */
  private pins(anim: Anim, flip: boolean): Pins {
    let byFlip = this.pinCache.get(anim)
    if (!byFlip) this.pinCache.set(anim, (byFlip = new Map()))
    const hit = byFlip.get(flip)
    if (hit) return hit
    const loop = anim.mode === 'loop'
    const N = loop ? PIN_N : PIN_N + 1
    const tempo = 1
    const parts = PIN_PARTS
    // 0. between two keyframes that share floor contacts (hands and toes in a
    //    push-up), keep those contacts on the floor: interpolating the joint
    //    angles alone lifts the toes mid-rep. Re-level the whole body with
    //    the same correction the keyframes got.
    const rot = this.levelBetween(anim, N, loop)
    this.sampleRot = rot
    const pos: THREE.Vector3[][] = parts.map(() => [])
    const gap: number[][] = parts.map(() => [])
    for (let i = 0; i < N; i++) {
      this.update(anim, (i / PIN_N) * tempo, tempo, flip, false)
      parts.forEach((c, k) => {
        gap[k][i] = this.partY(c) - this.floorY
        pos[k][i] = this.partCenter(c, new THREE.Vector3())
      })
    }
    // A part is planted when it is on the floor and not travelling over it:
    // a foot swinging past the floor (mountain climbers) must not be pinned.
    const speed = parts.map((_, k) =>
      pos[k].map((_, i) => {
        const a = pos[k][loop ? (i + N - 1) % N : Math.max(0, i - 1)], b = pos[k][loop ? (i + 1) % N : Math.min(N - 1, i + 1)]
        return Math.hypot(b.x - a.x, b.z - a.z) / 2
      }),
    )
    const planted = (k: number, i: number) => (1 - smooth(2, 4, gap[k][i])) * (1 - smooth(1, 2.5, speed[k][i]))
    // 1. body drift: least squares on the frame-to-frame motion of planted parts
    const prev = (i: number) => (loop ? (i + N - 1) % N : i - 1)
    const drift = [0, 1].map((ax) => {
      const W: number[] = [], R: number[] = []
      for (let i = 0; i < N; i++) {
        const j = prev(i)
        let w = 0, r = 0
        if (j >= 0)
          parts.forEach((c, k) => {
            const wk = Math.min(planted(k, i), planted(k, j)) * (PIN_WEIGHT[c] ?? 0)
            const dc = ax ? pos[k][i].z - pos[k][j].z : pos[k][i].x - pos[k][j].x
            w += wk
            r += wk * dc
          })
        W[i] = w
        R[i] = w > 0 ? r / w : 0
      }
      // minimise sum W_i (d_i - d_prev + R_i)^2 + lambda d_i^2  (Gauss-Seidel)
      const d = new Array(N).fill(0)
      const lam = 0.002
      for (let it = 0; it < 400; it++)
        for (let i = 0; i < N; i++) {
          let num = 0, den = lam
          const j = prev(i)
          if (j >= 0) {
            num += W[i] * (d[j] - R[i])
            den += W[i]
          }
          const n = loop ? (i + 1) % N : i + 1
          if (n < N && (loop || n > 0)) {
            num += W[n] * (d[n] + R[n])
            den += W[n]
          }
          d[i] = num / den
        }
      // a few light smoothing passes: the drift must never step between
      // samples (a whole-body jerk reads as a twitch)
      let out = d
      for (let pass = 0; pass < 3; pass++)
        out = out.map((_, i) => {
          const at = (j: number) => out[loop ? (j + N) % N : Math.min(N - 1, Math.max(0, j))]
          return (at(i - 1) + 2 * at(i) + at(i + 1)) / 4
        })
      return out
    })
    // 2. where each planted hand / foot should stay: the mean of its planted stretch
    const reach: Record<'lHand' | 'rHand' | 'lFoot' | 'rFoot', THREE.Vector3[]> = { lHand: [], rHand: [], lFoot: [], rFoot: [] }
    for (const end of ['lHand', 'rHand', 'lFoot', 'rFoot'] as const) {
      const ks = end.endsWith('Hand') ? [parts.indexOf(end as ContactName)] : [parts.indexOf(`${end[0]}Heel` as ContactName), parts.indexOf(`${end[0]}Toe` as ContactName)]
      const at = (k: number, i: number) => new THREE.Vector3(pos[k][i].x + drift[0][i], 0, pos[k][i].z + drift[1][i])
      for (const k of ks) {
        const on = (i: number) => planted(k, i) > 0.05
        const done = new Array(N).fill(false)
        for (let i0 = 0; i0 < N; i0++) {
          if (done[i0] || !on(i0)) continue
          // collect the stretch (wrapping for loops)
          let s = i0
          if (loop && i0 === 0) while (on(prev(s)) && prev(s) !== i0) s = prev(s)
          const idx: number[] = []
          for (let i = s; on(i) && !done[i]; i = loop ? (i + 1) % N : i + 1) {
            idx.push(i)
            done[i] = true
            if (!loop && i + 1 >= N) break
          }
          // A loop keeps the part at its mean position; a hold at where it ends
          // up, so the settled final pose is left as it is.
          const mean = new THREE.Vector3()
          if (!loop) mean.copy(at(k, idx[idx.length - 1]))
          else {
            let ws = 0
            for (const i of idx) {
              const w = planted(k, i)
              mean.addScaledVector(at(k, i), w)
              ws += w
            }
            mean.divideScalar(ws)
          }
          for (const i of idx) {
            const e = mean.clone().sub(at(k, i)).multiplyScalar(planted(k, i))
            const cur = reach[end][i]
            // a foot on heel and toe: average the two
            reach[end][i] = cur ? cur.add(e).multiplyScalar(0.5) : e
          }
        }
      }
    }
    // Smooth each reach over the samples too, so a hand or foot settling onto
    // the floor eases into place instead of being snapped there.
    for (const end of ['lHand', 'rHand', 'lFoot', 'rFoot'] as const) {
      const r = reach[end]
      if (!r.some(Boolean)) continue
      let cur = Array.from({ length: N }, (_, i) => r[i]?.clone() ?? new THREE.Vector3())
      for (let pass = 0; pass < 3; pass++)
        cur = cur.map((_, i) => {
          const at = (j: number) => cur[loop ? (j + N) % N : Math.min(N - 1, Math.max(0, j))]
          return at(i - 1).clone().add(at(i).clone().multiplyScalar(2)).add(at(i + 1)).multiplyScalar(0.25)
        })
      reach[end] = cur
    }
    this.sampleRot = null
    const out: Pins = { loop, n: N, drift, reach, rot }
    byFlip.set(flip, out)
    return out
  }

  private sampleRot: number[] | null = null

  /** Per-sample body rotation (deg) that keeps contacts shared by the two surrounding keyframes on the floor. */
  private levelBetween(anim: Anim, N: number, loop: boolean): number[] | null {
    const c = this.compile(anim)
    const n = c.poses.length
    const cs = c.anim.contacts
    if (!cs || n < 2) return null
    const segs = loop && !c.anim.closed ? n : n - 1
    const w = c.anim.beats && c.anim.beats.length === segs ? c.anim.beats : new Array(segs).fill(1)
    const total = w.reduce((a, b) => a + b, 0)
    const view = c.anim.view
    // the two contacts furthest apart, for a pair of keyframes
    const pairFor = (k0: number, k1: number): [ContactName, ContactName] | null => {
      const a = cs[k0] ?? [], b = cs[k1] ?? []
      const shared = a.filter((x) => b.includes(x))
      if (shared.length < 2) return null
      const rig = solve(c.poses[k0], view)
      let best: [ContactName, ContactName] | null = null, bd = -1
      for (let i = 0; i < shared.length; i++)
        for (let j = i + 1; j < shared.length; j++) {
          const p = contactOf(rig, shared[i]).p, q = contactOf(rig, shared[j]).p
          const d = Math.hypot(p.x - q.x, p.y - q.y)
          if (d > bd) (bd = d), (best = [shared[i], shared[j]])
        }
      return bd > 25 ? best : null
    }
    // rotation that levels the pair, solved on the mesh
    const levelRot = (p: Pose, pair: [ContactName, ContactName], d0: number) => {
      const A = this.parts.get(pair[0]), B = this.parts.get(pair[1])
      if (!A || !B) return 0
      const g = (d: number) => {
        this.pose({ ...p, rot: p.rot + d }, view)
        return this.minY(A) - this.minY(B)
      }
      let x0 = d0, x1 = d0 + 1, g0 = g(x0), g1 = g(x1)
      for (let it = 0; it < 6 && Math.abs(g1) > 0.1; it++) {
        if (Math.abs(g1 - g0) < 1e-4) break
        const x2 = Math.max(-25, Math.min(25, x1 - (g1 * (x1 - x0)) / (g1 - g0)))
        ;(x0 = x1), (g0 = g1), (x1 = x2), (g1 = g(x2))
      }
      return Math.abs(g1) < 1.5 ? x1 : NaN
    }
    const keyRot = new Map<string, number>()
    const out = new Array(N).fill(0)
    let any = false, last = 0
    for (let i = 0; i < N; i++) {
      const u = i / PIN_N
      if (!loop && u >= 1) break
      let acc = 0, s = 0
      for (; s < segs - 1 && u > acc + w[s] / total; s++) acc += w[s] / total
      const k0 = s, k1 = (s + 1) % n
      const pair = pairFor(k0, k1)
      if (!pair) continue
      const e = ease(Math.min(1, Math.max(0, (u - acc) / (w[s] / total || 1))))
      if (e < 1e-3 || e > 1 - 1e-3) continue
      const key = (k: number) => {
        const id = `${k}|${pair}`
        if (!keyRot.has(id)) keyRot.set(id, levelRot(c.poses[k], pair, 0))
        return keyRot.get(id)!
      }
      const r0 = key(k0), r1 = key(k1)
      if (Number.isNaN(r0) || Number.isNaN(r1)) continue
      const base = r0 * (1 - e) + r1 * e
      const p = poseAt(c, u, 1)
      const r = levelRot(p, pair, last)
      if (Number.isNaN(r)) {
        // no level solution here: fill it in from the neighbours below
        out[i] = NaN
        continue
      }
      last = r
      out[i] = last - base
      if (Math.abs(out[i]) > 0.05) any = true
    }
    if (!any) return null
    // Fill failed samples from their neighbours, then smooth lightly so the
    // correction never steps from one sample to the next.
    for (let i = 0; i < N; i++) {
      if (!Number.isNaN(out[i])) continue
      let a = i, b = i
      while (a > 0 && Number.isNaN(out[a])) a--
      while (b < N - 1 && Number.isNaN(out[b])) b++
      const va = Number.isNaN(out[a]) ? 0 : out[a], vb = Number.isNaN(out[b]) ? 0 : out[b]
      out[i] = b === a ? 0 : va + ((vb - va) * (i - a)) / (b - a)
    }
    const sm = out.map((_, i) => {
      const at = (j: number) => out[loop ? (j + N) % N : Math.min(N - 1, Math.max(0, j))]
      return (at(i - 1) + 2 * at(i) + at(i + 1)) / 4
    })
    return sm
  }

  private applyPins(P: Pins, u: number) {
    const f = u * PIN_N
    const i0 = Math.min(P.n - 1, Math.floor(f))
    const i1 = P.loop ? (i0 + 1) % P.n : Math.min(P.n - 1, i0 + 1)
    const a = f - Math.floor(f)
    const lerp = (x: number[]) => x[i0] * (1 - a) + x[i1] * a
    this.root.position.x += lerp(P.drift[0])
    this.root.position.z += lerp(P.drift[1])
    this.root.updateMatrixWorld(true)
    for (const end of ['lHand', 'rHand', 'lFoot', 'rFoot'] as const) {
      const e0 = P.reach[end][i0]
      const e1 = P.reach[end][i1]
      if (!e0 && !e1) continue
      const e = new THREE.Vector3()
      if (e0) e.addScaledVector(e0, 1 - a)
      if (e1) e.addScaledVector(e1, a)
      if (e.lengthSq() < 1e-6) continue
      const S = end[0] === 'l' ? 'L' : 'R'
      const arm = end.endsWith('Hand')
      this.reachIK(this.bone(`${S}_${arm ? 'UpperArm' : 'Thigh'}`), this.bone(`${S}_${arm ? 'Forearm' : 'Calf'}`), this.bone(`${S}_${arm ? 'Hand' : 'Foot'}`), e, `${S}_${arm ? 'UpperArm' : 'Thigh'}`)
    }
  }

  /** Two-bone IK: move the end joint by `delta` (world), keeping the limb's bend plane and the end's orientation. */
  private reachIK(upper: THREE.Bone, lower: THREE.Bone, end: THREE.Bone, delta: THREE.Vector3, key: string) {
    const S = upper.getWorldPosition(new THREE.Vector3())
    const E = lower.getWorldPosition(new THREE.Vector3())
    const W = end.getWorldPosition(new THREE.Vector3())
    const qEnd = end.getWorldQuaternion(new THREE.Quaternion())
    const la = E.distanceTo(S)
    const lb = W.distanceTo(E)
    // Bend the elbow / knee the only way the joint hinges: about its
    // anatomical axis (carried by the upper bone), never by where the joint
    // happens to sit now. A nearly straight limb has no reliable "current
    // side", and following it let knees flip backwards and twitch.
    const axis = this.hingeAxis(key).applyQuaternion(upper.getWorldQuaternion(new THREE.Quaternion()))
    // Where the joint goes for an end point at X (two-bone solution).
    const jointFor = (X: THREE.Vector3) => {
      const st = X.clone().sub(S)
      const d = Math.min(la + lb - 0.05, Math.max(Math.abs(la - lb) + 0.05, st.length()))
      const dir = st.normalize()
      const perp = dir.clone().cross(axis)
      if (perp.lengthSq() < 1e-6) return null
      perp.normalize()
      const cosA = (la * la + d * d - lb * lb) / (2 * la * d)
      const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA))
      return S.clone().addScaledVector(dir, la * cosA).addScaledVector(perp, la * sinA)
    }
    // Apply only the change between the solution for the current end point
    // and the one for the target, so a zero reach leaves the limb exactly as
    // posed (no jump when a reach fades in or out).
    const J0 = jointFor(W), J1 = jointFor(W.clone().add(delta))
    if (!J0 || !J1) return
    const q1 = new THREE.Quaternion().setFromUnitVectors(J0.sub(S).normalize(), J1.sub(S).normalize())
    this.setWorldQuat(upper, q1.multiply(upper.getWorldQuaternion(new THREE.Quaternion())))
    this.root.updateMatrixWorld(true)
    const E2 = lower.getWorldPosition(new THREE.Vector3())
    const Wn = end.getWorldPosition(new THREE.Vector3())
    const T = W.clone().add(delta)
    const q2 = new THREE.Quaternion().setFromUnitVectors(Wn.sub(E2).normalize(), T.sub(E2).normalize())
    this.setWorldQuat(lower, q2.multiply(lower.getWorldQuaternion(new THREE.Quaternion())))
    this.setWorldQuat(end, qEnd)
  }

  private hinges = new Map<string, THREE.Vector3>()
  /**
   * The hinge axis of the elbow or knee below an upper arm or thigh, in that
   * bone's own frame: found once from a neutral pose with the joint bent.
   * For a limb A-B-C bent the anatomical way, (B-A) x (C-B) is the axis.
   */
  private hingeAxis(key: string) {
    const upper = this.bone(key)
    let ax = this.hinges.get(key)
    if (!ax) {
      const cur = this.cur
      const S = key[0]
      const leg = key.endsWith('Thigh')
      const keep = new Map<THREE.Bone, THREE.Quaternion>()
      this.root.traverse((o) => { if ((o as THREE.Bone).isBone) keep.set(o as THREE.Bone, (o as THREE.Bone).quaternion.clone()) })
      const rp = this.root.position.clone(), rq = this.root.quaternion.clone()
      this.pose({ ...NEUTRAL, lKnee: 60, rKnee: 60, lEl: 60, rEl: 60 }, 'side')
      this.root.updateMatrixWorld(true)
      const lower = this.bone(`${S}_${leg ? 'Calf' : 'Forearm'}`), end = this.bone(`${S}_${leg ? 'Foot' : 'Hand'}`)
      const A = upper.getWorldPosition(new THREE.Vector3()), B = lower.getWorldPosition(new THREE.Vector3()), C = end.getWorldPosition(new THREE.Vector3())
      ax = B.clone().sub(A).cross(C.clone().sub(B)).normalize().applyQuaternion(upper.getWorldQuaternion(new THREE.Quaternion()).invert())
      this.hinges.set(key, ax)
      keep.forEach((q, b) => b.quaternion.copy(q))
      this.root.position.copy(rp)
      this.root.quaternion.copy(rq)
      this.root.updateMatrixWorld(true)
      this.cur = cur
    }
    return ax.clone()
  }

  private gripping = false
  /** Close the fingers around a handle (dumbbells, band), or relax them. Never curls a weight-bearing floor hand. */
  private grip(on: boolean, floorHands?: Set<'L' | 'R'>) {
    if (!on && !this.gripping) return
    this.gripping = on
    const st = this.cur
    for (const S of ['L', 'R'] as const) {
      for (const k of [0, 1, 2, 3, 4]) for (const j of ['', '1', '2']) {
        const b = this.bones.get(`${S}_Finger${k}${j}`)
        if (b) b.quaternion.copy(this.rest.get(b)!.q)
      }
      if (!on || !st || floorHands?.has(S)) continue
      this.root.updateMatrixWorld(true)
      const { d, n } = this.handFrame(S)
      const across = n.clone().cross(d).normalize()
      for (const k of [1, 2, 3, 4]) {
        const curl = [1.15, 1.45, 1.0]
        ;['', '1', '2'].forEach((j, i) => {
          const b = this.bones.get(`${S}_Finger${k}${j}`)
          if (!b) return
          this.setWorldQuat(b, new THREE.Quaternion().setFromAxisAngle(across, -curl[i]).multiply(b.getWorldQuaternion(new THREE.Quaternion())))
        })
      }
      // thumb wraps across the front of the handle
      ;['', '1', '2'].forEach((j, i) => {
        const b = this.bones.get(`${S}_Finger0${j}`)
        if (!b) return
        this.setWorldQuat(b, new THREE.Quaternion().setFromAxisAngle(d, (S === 'L' ? 1 : -1) * [0.5, 0.5, 0.4][i]).multiply(b.getWorldQuaternion(new THREE.Quaternion())))
      })
    }
  }

  /** Hand frame (world): wrist position, finger direction and palm normal. */
  handFrame(S: 'L' | 'R') {
    const st = this.cur!
    const hand = this.bone(`${S}_Hand`)
    const q = hand.getWorldQuaternion(new THREE.Quaternion()).multiply(st.neutral.get(`${S}_Hand`)!.clone().invert())
    return {
      p: hand.getWorldPosition(new THREE.Vector3()),
      d: st.hand[S].d.clone().applyQuaternion(q),
      n: st.hand[S].p.clone().applyQuaternion(q),
    }
  }

  /** Centre of a few vertices of a body part (posed, world space). */
  partCenter(c: ContactName, out = new THREE.Vector3()) {
    const ids = this.parts.get(c) ?? []
    out.set(0, 0, 0)
    const step = Math.max(1, Math.floor(ids.length / 24))
    let k = 0
    for (let i = 0; i < ids.length; i += step, k++) out.add(this.vtx(ids[i][0], ids[i][1], _w))
    return k ? out.divideScalar(k) : out
  }

  /**
   * A hand bearing weight on the floor lies flat: palm down, fingers along the
   * floor. When declared as a floor contact, flatten the palm regardless of
   * initial wrist orientation (fixes front-view side plank, half moon, reverse
   * table, floor dips, lizard). Otherwise only flatten hands already palm-down.
   */
  private plantHands(floorHands?: Set<'L' | 'R'>) {
    const st = this.cur
    if (!st) return false
    let moved = false
    for (const S of ['L', 'R'] as const) {
      const hand = this.bone(`${S}_Hand`)
      const qh = hand.getWorldQuaternion(new THREE.Quaternion())
      const delta = qh.clone().multiply(st.neutral.get(`${S}_Hand`)!.clone().invert())
      const n = st.hand[S].p.clone().applyQuaternion(delta)
      const gap = this.minY(this.parts.get(S === 'L' ? 'lHand' : 'rHand') ?? []) - this.floorY
      const wrist = hand.getWorldPosition(new THREE.Vector3()).y - this.floorY
      const declared = floorHands?.has(S) ?? false
      const w = declared
        ? (1 - smooth(2, 10, gap)) * (1 - smooth(13, 21, wrist))
        : (1 - smooth(2, 7, gap)) * smooth(0.1, -0.3, n.y) * (1 - smooth(11, 16, wrist))
      if (w < 0.01) continue
      // Avoid 180° flip ambiguity if palm points straight up
      const down = new THREE.Vector3(0, -1, 0)
      const q = n.y > 0.99
        ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI)
        : new THREE.Quaternion().setFromUnitVectors(n, down)
      q.slerp(new THREE.Quaternion(), 1 - w)
      const flat = q.clone().multiply(qh)
      // Share axial twist with the forearm so flattening a vertical hand (forearm plank) doesn't wring the wrist.
      const elbow = this.bone(`${S}_Forearm`)
      const fAxis = hand.getWorldPosition(new THREE.Vector3()).sub(elbow.getWorldPosition(new THREE.Vector3()))
      if (fAxis.lengthSq() > 1e-4) {
        fAxis.normalize()
        const nProj = n.clone().addScaledVector(fAxis, -n.dot(fAxis))
        const dProj = down.clone().addScaledVector(fAxis, -down.dot(fAxis))
        if (nProj.lengthSq() > 0.04 && dProj.lengthSq() > 0.04) {
          nProj.normalize()
          dProj.normalize()
          const twistAng = Math.atan2(new THREE.Vector3().crossVectors(nProj, dProj).dot(fAxis), nProj.dot(dProj)) * w * 0.55
          if (Math.abs(twistAng) > 0.02) {
            this.setWorldQuat(elbow, new THREE.Quaternion().setFromAxisAngle(fAxis, twistAng).multiply(elbow.getWorldQuaternion(new THREE.Quaternion())))
          }
        }
      }
      this.setWorldQuat(hand, flat)
      moved = true
      // A palm laid flat about a high wrist floats: swing the forearm (elbow on
      // the floor) or the whole arm down until the palm rests on the floor.
      this.skin()
      const lift = this.minY(this.parts.get(S === 'L' ? 'lHand' : 'rHand') ?? []) - this.floorY
      const kElbow = 1 - smooth(9, 15, elbow.getWorldPosition(new THREE.Vector3()).y - this.floorY)
      const drop = Math.min(smooth(0, 1.5, lift) * Math.min(lift, 8), 8) * w
      for (const [pivot, k] of [[elbow, kElbow], [this.bone(`${S}_UpperArm`), 1 - kElbow]] as const) {
        if (k < 0.01) continue
        const P = pivot.getWorldPosition(new THREE.Vector3())
        const v = hand.getWorldPosition(new THREE.Vector3()).sub(P)
        const vh = new THREE.Vector3(v.x, 0, v.z)
        const h = vh.length()
        if (h < 1) continue
        const axis = vh.clone().cross(new THREE.Vector3(0, 1, 0)).normalize()
        const ang = (-Math.min(drop, h * 0.5) / h) * k * smooth(4, 10, h)
        this.setWorldQuat(pivot, new THREE.Quaternion().setFromAxisAngle(axis, ang).multiply(pivot.getWorldQuaternion(new THREE.Quaternion())))
      }
      this.setWorldQuat(hand, flat)
    }
    return moved
  }

  /** Capture current root + bone local transforms for smooth cross-fades between moves. */
  snapshot() {
    const bones = new Map<THREE.Bone, THREE.Quaternion>()
    for (const b of this.bones.values()) bones.set(b, b.quaternion.clone())
    return { pos: this.root.position.clone(), quat: this.root.quaternion.clone(), bones }
  }

  /** Blend the currently posed skeleton from a prior snapshot (a = 0: snapshot, a = 1: current). */
  blendFrom(snap: ReturnType<Driver['snapshot']>, a: number) {
    const w = 1 - a
    if (w <= 0.001) return
    this.root.position.lerp(snap.pos, w)
    this.root.quaternion.slerp(snap.quat, w)
    for (const [b, q] of snap.bones) b.quaternion.slerp(q, w)
    this.skin()
    const low = this.lowest()
    if (low < this.floorY - 0.1) {
      this.root.position.y += this.floorY - low
      this.root.updateMatrixWorld(true)
    }
  }

  /** The view (side or front) the 3D figure plays a move in. */
  viewOf(anim: Anim) {
    return this.compile(anim).anim.view
  }

  /** World-space bounds of the figure across one cycle of a move. */
  bounds(anim: Anim, tempo: number, flip = false) {
    const box = new THREE.Box3()
    const n = anim.mode === 'loop' ? 10 : 4
    for (let i = 0; i <= n; i++) {
      const t = anim.mode === 'loop' ? (i / n) * tempo : (i / n) * tempo * 1.2
      this.update(anim, t, tempo, flip)
      for (const [mi, k] of this.sample) box.expandByPoint(this.vtx(mi, k, _w))
      for (const [mi, k] of this.headSample) box.expandByPoint(this.vtx(mi, k, _w))
    }
    return box
  }
}
