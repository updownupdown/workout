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
    const half = 4.6
    const below = 3.4
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI / 2 - (i / 8) * Math.PI // +90° (side edge) .. -90° (other edge)
      const lift = Math.abs(Math.sin(a)) > 0.99 ? 1.2 : 0
      pts.push(ball.clone().addScaledVector(side, Math.sin(a) * half).addScaledVector(up, -Math.cos(a) * below + lift))
    }
    return { pts, fwd }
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

  /** Colour a strip by how far it is stretched past the slackest it has been. */
  private tint(i: number, len: number) {
    const r = this.rest[i] === undefined ? len : Math.min(this.rest[i], len)
    this.rest[i] = r
    const x = Math.min(1, Math.max(0, (len / r - 1) / 0.45))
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
    const bells = anim.props === 'dumbbells'
    this.bells.forEach((g, i) => {
      g.visible = bells
      if (!bells) return
      const axis = this.grip(d, i ? 'R' : 'L', g.position)
      g.quaternion.setFromUnitVectors(Y, axis)
    })
    if (this.restFor !== anim) {
      this.restFor = anim
      this.rest = []
    }
    let k = 0
    if (anim.band === 'thighs') {
      // a loop just above the knees, round both thighs
      const ring: THREE.Vector3[] = []
      const ctr = (S: 'L' | 'R') => {
        const h = d.bone(`${S}_Thigh`).getWorldPosition(new THREE.Vector3())
        const kn = d.bone(`${S}_Calf`).getWorldPosition(new THREE.Vector3())
        return { c: h.lerp(kn, 0.78), ax: kn.clone().sub(d.bone(`${S}_Thigh`).getWorldPosition(new THREE.Vector3())).normalize() }
      }
      const L = ctr('L')
      const R = ctr('R')
      const ax = L.ax.clone().add(R.ax).normalize()
      const across = R.c.clone().sub(L.c)
      const gap = across.length()
      across.addScaledVector(ax, -across.dot(ax)).normalize()
      const fwd = ax.clone().cross(across).normalize()
      const r = 7.6
      // right half-circle round the right thigh, left half round the left
      for (let i = 0; i <= 8; i++) {
        const t = -Math.PI / 2 + (i / 8) * Math.PI
        ring.push(R.c.clone().addScaledVector(across, Math.cos(t) * r).addScaledVector(fwd, Math.sin(t) * r))
      }
      for (let i = 0; i <= 8; i++) {
        const t = Math.PI / 2 + (i / 8) * Math.PI
        ring.push(L.c.clone().addScaledVector(across, Math.cos(t) * r).addScaledVector(fwd, Math.sin(t) * r))
      }
      const mat = this.tint(0, gap)
      for (let i = 0; i < ring.length; i++) this.seg(k++, ring[i], ring[(i + 1) % ring.length], mat, ax)
    } else {
      // Ends on a foot wrap round it. All hands on the same foot share one
      // band: with one hand it loops under the foot and back to that hand,
      // with two it runs hand, under the foot, other hand.
      const feet = new Map<'l' | 'r', BandPoint[]>()
      const plain: [BandPoint, BandPoint][] = []
      for (const [p, q] of this.pairs(anim, pose, flip)) {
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
        k = this.strip(k, this.line(pts[0], a), mat, fwd, BAND_W_HAND)
        k = this.strip(k, pts, mat, fwd)
        k = this.strip(k, this.line(pts[8], b), mat, fwd, BAND_W_HAND)
      }
      for (const [p, q] of plain) {
        const a = this.point(d, p, _a)
        const b = this.point(d, q, _b)
        const mat = this.tint(band++, a.distanceTo(b))
        const across = /Hand$/.test(p) ? this.grip(d, p === 'lHand' ? 'L' : 'R', _m).clone() : Y
        const mid = a.clone().lerp(b, 0.5)
        k = this.strip(k, this.line(mid, a, 3), mat, across, BAND_W_HAND)
        k = this.strip(k, this.line(mid, b, 3), mat, across, BAND_W_HAND)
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
