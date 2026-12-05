import * as THREE from 'three'
import type { Anim, BandPoint } from '../anim'
import type { Driver } from './rig'
import type { Pose } from '../skeleton'

/**
 * Equipment shown with the 3D figure: a dumbbell in each hand, or a
 * resistance band between hands and feet (or looped around the thighs).
 * Rebuilt from the posed skeleton every frame.
 */

/** Band cross-section: a wide, thin strip (cm). It gathers narrower in the hand. */
const BAND_W = 4.2
const BAND_W_HAND = 1.8
const BAND_T = 0.28
/** Colour runs from orange-yellow when slack to red as the band stretches. */
const SLACK = new THREE.Color(0xf5a524)
const TAUT = new THREE.Color(0xd62a24)
const _w = new THREE.Vector3()
const _n = new THREE.Vector3()
const _d = new THREE.Vector3()
const _mx = new THREE.Matrix4()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _m = new THREE.Vector3()
const Y = new THREE.Vector3(0, 1, 0)

function dumbbell(metal: THREE.Material, rubber: THREE.Material) {
  const g = new THREE.Group()
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 15, 12), metal)
  g.add(handle)
  for (const s of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 4.2, 6), rubber)
    head.position.y = s * 8.6
    g.add(head)
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.8, 12), metal)
    cap.position.y = s * 11
    g.add(cap)
  }
  g.traverse((o) => {
    o.castShadow = true
    o.receiveShadow = true
  })
  return g
}

export class Props {
  readonly root = new THREE.Group()
  private bells: THREE.Group[]
  private segs: THREE.Mesh[] = []
  /** One material per band strip, so each can colour by its own stretch. */
  private mats: THREE.MeshStandardMaterial[] = []
  private segGeo = new THREE.BoxGeometry(1, 1, 1)
  /** Shortest length seen for each strip in the current move: its rest length. */
  private restCache = new WeakMap<Anim, number[]>()
  private rest: number[] = []
  private restFor: Anim | null = null

  constructor() {
    const metal = new THREE.MeshStandardMaterial({ color: 0xb9c0c8, metalness: 0.85, roughness: 0.32 })
    const rubber = new THREE.MeshStandardMaterial({ color: 0x24282f, roughness: 0.7 })
    this.bells = [dumbbell(metal, rubber), dumbbell(metal, rubber)]
    this.root.add(...this.bells)
  }

  /** Grip centre and handle axis for a hand. */
  private grip(d: Driver, S: 'L' | 'R', out: THREE.Vector3) {
    const f = d.handFrame(S)
    out.copy(f.p).addScaledVector(f.d, 7.5).addScaledVector(f.n, 2.6)
    return f.n.clone().cross(f.d).normalize()
  }

  private point(d: Driver, p: BandPoint, out: THREE.Vector3) {
    switch (p) {
      case 'lHand':
      case 'rHand':
        this.grip(d, p === 'lHand' ? 'L' : 'R', out)
        return out
      case 'lFoot':
      case 'rFoot':
      case 'lToe':
      case 'rToe':
        return this.footFrame(d, p[0] as 'l' | 'r').ball.clone()
      case 'lKnee':
      case 'rKnee':
        return d.partCenter(p, out)
      default:
        return d.bone('R_Toe0').getWorldPosition(out)
    }
  }

  /** The ball of the foot, with the foot's long axis, its up and its sideways direction. */
  private footFrame(d: Driver, s: 'l' | 'r') {
    const heel = d.partCenter(`${s}Heel`, new THREE.Vector3())
    const toe = d.partCenter(`${s}Toe`, new THREE.Vector3())
    const ank = d.bone(`${s === 'l' ? 'L' : 'R'}_Foot`).getWorldPosition(new THREE.Vector3())
    const fwd = toe.clone().sub(heel).normalize()
    const ball = heel.clone().lerp(toe, 0.62)
    const up = ank.clone().sub(ball)
    up.addScaledVector(fwd, -up.dot(fwd)).normalize()
    const side = fwd.clone().cross(up).normalize()
    return { ball, fwd, up, side }
  }

  /**
   * The band's path round a foot: up one side of the forefoot, under the sole
   * and up the other side, so it wraps the foot like a stirrup instead of
   * starting in mid-air. Points run from the `side` edge to the opposite edge.
   */
  private stirrup(d: Driver, s: 'l' | 'r') {
    const { ball, up, side, fwd } = this.footFrame(d, s)
    const pts: THREE.Vector3[] = []
    const half = 5.4
    const below = 3.6
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI / 2 - (i / 8) * Math.PI // +90° (side edge) .. -90° (other edge)
      const lift = Math.abs(Math.sin(a)) > 0.99 ? 1.2 : 0
      pts.push(ball.clone().addScaledVector(side, Math.sin(a) * half).addScaledVector(up, -Math.cos(a) * below + lift))
    }
    return { pts, fwd }
  }

  /** Clothed exterior body capsules used to keep every resistance band outside the body. */
  private bodyCapsules(d: Driver) {
    const pos = (n: string) => d.bone(n).getWorldPosition(new THREE.Vector3())
    const head = pos('Head')
    const nose = pos('MNose')
    const hDir = nose.clone().sub(head)
    if (hDir.lengthSq() > 1e-4) hDir.normalize()
    else hDir.set(0, 0, 1)
    const pelvis = pos('Pelvis')
    const spine1 = pos('Spine1')
    const spine2 = pos('Spine2')
    const neck = pos('Neck')
    const up = neck.clone().sub(pelvis).normalize()
    const headTop = head.clone().addScaledVector(up, 11)
    const headBot = head.clone().addScaledVector(up, -3)
    return [
      { id: 'pelvis', a: pelvis, b: spine1, r: 15.0 },
      { id: 'chest', a: spine1, b: neck, r: 14.5 },
      { id: 'upperChest', a: spine2, b: neck, r: 14.8 },
      { id: 'head', a: headBot, b: headTop, r: 12.2 },
      { id: 'lThigh', a: pos('L_Thigh'), b: pos('L_Calf'), r: 11.2 },
      { id: 'rThigh', a: pos('R_Thigh'), b: pos('R_Calf'), r: 11.2 },
      { id: 'lCalf', a: pos('L_Calf'), b: pos('L_Foot'), r: 9.0 },
      { id: 'rCalf', a: pos('R_Calf'), b: pos('R_Foot'), r: 9.0 },
      { id: 'lUpperArm', a: pos('L_UpperArm'), b: pos('L_Forearm'), r: 6.5 },
      { id: 'rUpperArm', a: pos('R_UpperArm'), b: pos('R_Forearm'), r: 6.5 },
      { id: 'lForearm', a: pos('L_Forearm'), b: pos('L_Hand'), r: 6.2 },
      { id: 'rForearm', a: pos('R_Forearm'), b: pos('R_Hand'), r: 6.2 },
    ]
  }

  /**
   * Route a band strand from p0 to p1 smoothly around the exterior of all body
   * capsules, biased toward an anatomically outward direction so strands stay
   * clearly outside the body without popping sides.
   */
  private routeOutside(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    caps: { id: string; a: THREE.Vector3; b: THREE.Vector3; r: number }[],
    bias: THREE.Vector3,
    skipStart?: string,
    skipEnd?: string,
    n = 10,
  ) {
    const pts = this.line(p0, p1, n)
    const ab = new THREE.Vector3()
    const q = new THREE.Vector3()
    const v = new THREE.Vector3()
    const pushDir = new THREE.Vector3()
    const margin = 1.4
    const smoothstep = (e0: number, e1: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
      return t * t * (3 - 2 * t)
    }
    const pushPass = () => {
      for (let i = 1; i < n; i++) {
        const u = i / n
        const P = pts[i]
        for (const cap of caps) {
          let scale = 1
          if (cap.id === skipStart) scale = smoothstep(0.06, 0.3, u)
          else if (cap.id === skipEnd) scale = smoothstep(0.06, 0.3, 1 - u)
          if (scale <= 0.01) continue
          ab.subVectors(cap.b, cap.a)
          const L2 = ab.lengthSq()
          const s = L2 > 1e-6 ? Math.min(1, Math.max(0, P.clone().sub(cap.a).dot(ab) / L2)) : 0
          q.copy(cap.a).addScaledVector(ab, s)
          v.subVectors(P, q)
          const dist = v.length()
          const R = cap.r * scale + margin
          if (dist < R) {
            if (dist < 1e-4) {
              pushDir.copy(bias)
            } else {
              pushDir.copy(v).divideScalar(dist)
              // If the point fell on the interior side of a limb/torso, steer it
              // around the exterior side along `bias` instead of pushing inward.
              const align = pushDir.dot(bias)
              if (align < 0.25) {
                pushDir.addScaledVector(bias, 1.4 - align)
              }
            }
            if (pushDir.lengthSq() < 1e-6) pushDir.set(0, 1, 0)
            pushDir.normalize()
            P.copy(q).addScaledVector(pushDir, R)
          }
        }
      }
    }
    for (let it = 0; it < 4; it++) {
      pushPass()
      if (it < 3) {
        for (let i = 1; i < n; i++) {
          _m.copy(pts[i - 1]).add(pts[i + 1]).multiplyScalar(0.5)
          pts[i].lerp(_m, 0.32)
        }
      }
    }
    return pts
  }

  private material(i: number) {
    let m = this.mats[i]
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: SLACK, roughness: 0.55, side: THREE.DoubleSide })
      this.mats[i] = m
    }
    return m
  }

  /**
   * One flat piece of band from a to b. `across` is the direction the band's
   * width lies in; it is squared up against the piece so the strip stays flat.
   */
  private seg(i: number, a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material, across: THREE.Vector3, w = BAND_W) {
    let m = this.segs[i]
    if (!m) {
      m = new THREE.Mesh(this.segGeo, mat)
      m.castShadow = true
      this.segs[i] = m
      this.root.add(m)
    }
    m.material = mat
    m.visible = true
    const len = a.distanceTo(b)
    _d.copy(b).sub(a).divideScalar(len || 1)
    _w.copy(across).addScaledVector(_d, -across.dot(_d))
    if (_w.lengthSq() < 1e-6) _w.set(1, 0, 0).addScaledVector(_d, -_d.x)
    _w.normalize()
    _n.copy(_w).cross(_d)
    _mx.makeBasis(_w, _d, _n)
    m.quaternion.setFromRotationMatrix(_mx)
    m.position.copy(a).add(b).multiplyScalar(0.5)
    // overlap pieces slightly so the joints between them do not open up
    m.scale.set(w, Math.max(0.01, len + 0.4), BAND_T)
  }

  /** A strip through `pts`, tapering to `wEnd` at the last point if given. */
  private strip(k: number, pts: THREE.Vector3[], mat: THREE.Material, across: THREE.Vector3, wEnd = BAND_W) {
    const n = pts.length - 1
    for (let i = 0; i < n; i++) this.seg(k++, pts[i], pts[i + 1], mat, across, BAND_W + (wEnd - BAND_W) * ((i + 0.5) / n))
    return k
  }

  /** Points from a to b, split so a tapering strip can narrow smoothly. */
  private line(a: THREE.Vector3, b: THREE.Vector3, n = 4) {
    return [...Array(n + 1).keys()].map((i) => a.clone().lerp(b, i / n))
  }

  /** Measure current band lengths (for pre-sampling rest lengths across a move). */
  private measureLengths(d: Driver, anim: Anim, pose: Pose, flip: boolean): number[] {
    if (anim.band === 'thighs') {
      const L = d.bone('L_Thigh').getWorldPosition(new THREE.Vector3()).lerp(d.bone('L_Calf').getWorldPosition(new THREE.Vector3()), 0.78)
      const R = d.bone('R_Thigh').getWorldPosition(new THREE.Vector3()).lerp(d.bone('R_Calf').getWorldPosition(new THREE.Vector3()), 0.78)
      return [L.distanceTo(R)]
    }
    const feet = new Map<'l' | 'r', BandPoint[]>()
    const plain: [BandPoint, BandPoint][] = []
    for (const [p, q] of this.pairs(anim, pose, flip)) {
      const fp = /Foot$|Toe$/.test(p) ? p : /Foot$|Toe$/.test(q) ? q : null
      if (!fp) { plain.push([p, q]); continue }
      const other = fp === p ? q : p
      const s = fp[0] as 'l' | 'r'
      if (!feet.has(s)) feet.set(s, [])
      if (!feet.get(s)!.includes(other)) feet.get(s)!.push(other)
    }
    const out: number[] = []
    for (const [s, ends] of feet) {
      const { pts } = this.stirrup(d, s)
      const a = this.point(d, ends[0], new THREE.Vector3())
      const b = ends[1] ? this.point(d, ends[1], new THREE.Vector3()) : a.clone()
      if (ends[1] && a.distanceTo(pts[0]) + b.distanceTo(pts[8]) > a.distanceTo(pts[8]) + b.distanceTo(pts[0])) pts.reverse()
      out.push(a.distanceTo(pts[0]) + b.distanceTo(pts[8]))
    }
    for (const [p, q] of plain) out.push(this.point(d, p, _a).distanceTo(this.point(d, q, _b)))
    return out
  }

  /** Pre-sample minimum band length across the move so tension colour is accurate from frame 0. */
  private ensureRest(d: Driver, anim: Anim) {
    const hit = this.restCache.get(anim)
    if (hit) {
      this.rest = hit
      return
    }
    if (!anim.band) {
      this.rest = []
      return
    }
    const snap = d.snapshot()
    const c = d.compile(anim)
    const min: number[] = []
    const N = Math.max(2, c.poses.length)
    for (let i = 0; i < N; i++) {
      const p = c.poses[i]
      d.pose(p, c.anim.view)
      const lens = this.measureLengths(d, c.anim, p, false)
      lens.forEach((L, idx) => (min[idx] = min[idx] === undefined ? L : Math.min(min[idx], L)))
    }
    d.blendFrom(snap, 0)
    this.restCache.set(anim, min)
    this.rest = min
  }

  /** Colour a strip by how far it is stretched past the slackest it has been. */
  private tint(i: number, len: number) {
    const r = this.rest[i] === undefined ? len : Math.min(this.rest[i], len)
    this.rest[i] = r
    const x = Math.min(1, Math.max(0, (len / (r || 1) - 1) / 0.45))
    const t = x * x * (3 - 2 * x)
    const m = this.material(i)
    m.color.copy(SLACK).lerp(TAUT, t)
    return m
  }

  /**
   * Band pairs as the 3D figure shows them. A side view names one side only:
   * an end on a hand or foot is shared with the other one when both limbs do
   * the same thing (both hands hold the band), so a two-handed pull on one foot
   * shows as a V. Mirrored for the left side of a sided move.
   */
  private pairs(anim: Anim, pose: Pose, flip: boolean): [BandPoint, BandPoint][] {
    const band = anim.band
    if (!Array.isArray(band)) return []
    const other = (p: BandPoint): BandPoint => (p[0] === 'l' ? 'r' + p.slice(1) : p[0] === 'r' ? 'l' + p.slice(1) : p) as BandPoint
    const same = (...ks: string[]) => ks.every((k) => Math.abs(pose[`l${k}` as keyof Pose] - pose[`r${k}` as keyof Pose]) < 12)
    const sym = (p: BandPoint) => (/Hand$/.test(p) ? same('Sh', 'El') : /Foot$|Toe$|Knee$/.test(p) ? same('Hip', 'Knee') : false)
    let out: [BandPoint, BandPoint][] = band.map(([p, q]) => (flip ? [other(p), other(q)] : [p, q]))
    if (anim.view === 'side') {
      const more: [BandPoint, BandPoint][] = []
      for (const [p, q] of out) {
        const o: [BandPoint, BandPoint] = [sym(p) ? other(p) : p, sym(q) ? other(q) : q]
        if ((o[0] !== p || o[1] !== q) && !out.concat(more).some(([x, y]) => x === o[0] && y === o[1])) more.push(o)
      }
      out = out.concat(more)
    }
    return out
  }

  update(d: Driver, anim: Anim, pose: Pose, flip = false) {
    const eff = d.compile(anim).anim
    const bells = eff.props === 'dumbbells'
    const goblet = eff.props === 'goblet'
    if (goblet) {
      const l = new THREE.Vector3()
      const r = new THREE.Vector3()
      this.grip(d, 'L', l)
      this.grip(d, 'R', r)
      const g = this.bells[0]
      g.visible = true
      g.position.copy(l).add(r).multiplyScalar(0.5)
      const up = d.bone('Neck').getWorldPosition(new THREE.Vector3()).sub(d.bone('Pelvis').getWorldPosition(new THREE.Vector3())).normalize()
      g.quaternion.setFromUnitVectors(Y, up)
      this.bells[1].visible = false
    } else {
      this.bells.forEach((g, i) => {
        g.visible = bells
        if (!bells) return
        const axis = this.grip(d, i ? 'R' : 'L', g.position)
        g.quaternion.setFromUnitVectors(Y, axis)
      })
    }
    if (this.restFor !== anim) {
      this.restFor = anim
      this.ensureRest(d, anim)
    }
    let k = 0
    if (eff.band === 'thighs') {
      // a loop just above the knees, hugging cleanly outside both thighs (including loose pants)
      const ring: THREE.Vector3[] = []
      const ctr = (S: 'L' | 'R') => {
        const h = d.bone(`${S}_Thigh`).getWorldPosition(new THREE.Vector3())
        const kn = d.bone(`${S}_Calf`).getWorldPosition(new THREE.Vector3())
        const ax = kn.clone().sub(h).normalize()
        const c = h.clone().lerp(kn, 0.78)
        // Measure the actual exterior mesh radius around the band slice so it never sinks into pants.
        const dists: number[] = []
        const tmp = new THREE.Vector3()
        for (const [mi, idx] of d.sample) {
          d.vtx(mi, idx, tmp)
          const rel = tmp.sub(c)
          const along = rel.dot(ax)
          if (Math.abs(along) > 6) continue
          rel.addScaledVector(ax, -along)
          const rad = rel.length()
          if (rad < 16) dists.push(rad)
        }
        dists.sort((x, y) => x - y)
        const meshR = dists.length ? dists[Math.floor(dists.length * 0.95)] : 9.6
        return { c, ax, r: Math.max(10.0, Math.min(12.4, meshR + 0.8)) }
      }
      const L = ctr('L')
      const R = ctr('R')
      const ax = L.ax.clone().add(R.ax).normalize()
      const across = R.c.clone().sub(L.c)
      const gap = across.length()
      across.addScaledVector(ax, -across.dot(ax)).normalize()
      const fwd = ax.clone().cross(across).normalize()
      // right half-circle round the right thigh, left half round the left
      for (let i = 0; i <= 8; i++) {
        const t = -Math.PI / 2 + (i / 8) * Math.PI
        ring.push(R.c.clone().addScaledVector(across, Math.cos(t) * R.r).addScaledVector(fwd, Math.sin(t) * R.r))
      }
      for (let i = 0; i <= 8; i++) {
        const t = Math.PI / 2 + (i / 8) * Math.PI
        ring.push(L.c.clone().addScaledVector(across, Math.cos(t) * L.r).addScaledVector(fwd, Math.sin(t) * L.r))
      }
      const mat = this.tint(0, gap)
      for (let i = 0; i < ring.length; i++) this.seg(k++, ring[i], ring[(i + 1) % ring.length], mat, ax)
    } else if (Array.isArray(eff.band) && eff.band.length) {
      // Ends on a foot wrap round it. All hands on the same foot share one
      // band: with one hand it loops under the foot and back to that hand,
      // with two it runs hand, under the foot, other hand.
      const caps = this.bodyCapsules(d)
      const pelvisP = d.bone('Pelvis').getWorldPosition(new THREE.Vector3())
      const neckP = d.bone('Neck').getWorldPosition(new THREE.Vector3())
      const bodyUp = neckP.clone().sub(pelvisP).normalize()
      const bodyRight = d.bone('R_Thigh').getWorldPosition(new THREE.Vector3())
        .sub(d.bone('L_Thigh').getWorldPosition(new THREE.Vector3()))
      if (bodyRight.lengthSq() > 1e-4) bodyRight.normalize()
      else bodyRight.set(1, 0, 0)
      const chestFwd = d.bone('MNose').getWorldPosition(new THREE.Vector3())
        .sub(d.bone('Head').getWorldPosition(new THREE.Vector3()))
      chestFwd.addScaledVector(bodyUp, -chestFwd.dot(bodyUp))
      if (chestFwd.lengthSq() > 1e-4) chestFwd.normalize()
      else chestFwd.set(0, 0, 1)

      const feet = new Map<'l' | 'r', BandPoint[]>()
      const plain: [BandPoint, BandPoint][] = []
      for (const [p, q] of this.pairs(eff, pose, flip)) {
        const fp = /Foot$|Toe$/.test(p) ? p : /Foot$|Toe$/.test(q) ? q : null
        if (!fp) {
          plain.push([p, q])
          continue
        }
        const other = fp === p ? q : p
        const s = fp[0] as 'l' | 'r'
        if (!feet.has(s)) feet.set(s, [])
        if (!feet.get(s)!.includes(other)) feet.get(s)!.push(other)
      }
      let band = 0
      for (const [s, ends] of feet) {
        const { pts, fwd } = this.stirrup(d, s)
        const a = this.point(d, ends[0], new THREE.Vector3())
        const b = ends[1] ? this.point(d, ends[1], new THREE.Vector3()) : a.clone()
        // run the band so the first hand meets the nearer edge of the foot
        if (ends[1] && a.distanceTo(pts[0]) + b.distanceTo(pts[8]) > a.distanceTo(pts[8]) + b.distanceTo(pts[0])) pts.reverse()
        const len = a.distanceTo(pts[0]) + b.distanceTo(pts[8])
        const mat = this.tint(band++, len)
        const outSide = bodyRight.clone().multiplyScalar(s === 'r' ? 1 : -1)
        const biasFor = (handPt: BandPoint, handPos: THREE.Vector3, strandIdx: 0 | 1) => {
          const sameSide = handPt[0] === s
          if (!sameSide) {
            // Cross-body (e.g. quadruped kickback): route cleanly around the outside of the standing knee on the hand's side.
            const handOut = bodyRight.clone().multiplyScalar(handPt[0] === 'r' ? 1 : -1)
            return handOut.multiplyScalar(1.0).addScaledVector(Y, -0.25).normalize()
          }
          if (handPos.y > neckP.y - 12 && bodyUp.y > 0.7) {
            // Overhead press: route cleanly outside the leg, hip, shoulder, and arm — never across torso/face.
            const spread = strandIdx === 0 ? 0.35 : -0.15
            return outSide.clone().multiplyScalar(1.0).addScaledVector(chestFwd, spread).normalize()
          }
          if (bodyUp.y < 0.7 || Math.hypot(pts[0].x - pelvisP.x, pts[0].z - pelvisP.z) > 45) {
            // Seated row / supine leg press / hamstring stretch: keep clearly above and outside the legs.
            return outSide.clone().multiplyScalar(0.75).addScaledVector(Y, 0.7).normalize()
          }
          // Standing curls / deadlifts / lateral raises: route outside-front of legs and forearms.
          return outSide.clone().multiplyScalar(0.85).addScaledVector(chestFwd, 0.55).normalize()
        }
        const footCalf = `${s}Calf`
        const end0Forearm = /Hand$/.test(ends[0]) ? `${ends[0][0]}Forearm` : undefined
        const end1Pt = ends[1] ?? ends[0]
        const end1Forearm = /Hand$/.test(end1Pt) ? `${end1Pt[0]}Forearm` : undefined
        const strand0 = this.routeOutside(pts[0], a, caps, biasFor(ends[0], a, 0), footCalf, end0Forearm, 10)
        const strand1 = this.routeOutside(pts[8], b, caps, biasFor(end1Pt, b, 1), footCalf, end1Forearm, 10)
        k = this.strip(k, strand0, mat, fwd, BAND_W_HAND)
        k = this.strip(k, pts, mat, fwd)
        k = this.strip(k, strand1, mat, fwd, BAND_W_HAND)
      }
      for (const [p, q] of plain) {
        const a = this.point(d, p, _a).clone()
        const b = this.point(d, q, _b).clone()
        const mat = this.tint(band++, a.distanceTo(b))
        const across = /Hand$/.test(p) ? this.grip(d, p === 'lHand' ? 'L' : 'R', _m).clone() : Y
        const skipA = /Hand$/.test(p) ? `${p[0]}Forearm` : undefined
        const skipB = /Hand$/.test(q) ? `${q[0]}Forearm` : undefined
        const pts = this.routeOutside(a, b, caps, chestFwd, skipA, skipB, 10)
        const half = Math.floor(pts.length / 2)
        k = this.strip(k, pts.slice(0, half + 1).reverse(), mat, across, BAND_W_HAND)
        k = this.strip(k, pts.slice(half), mat, across, BAND_W_HAND)
      }
    }
    for (; k < this.segs.length; k++) this.segs[k].visible = false
  }

  dispose() {
    this.segGeo.dispose()
    for (const m of this.mats) m.dispose()
    this.root.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && m.geometry !== this.segGeo && !this.mats.includes(m.material as THREE.MeshStandardMaterial)) {
        m.geometry.dispose()
        ;(m.material as THREE.Material).dispose()
      }
    })
  }
}
