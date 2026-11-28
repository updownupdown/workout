import * as THREE from 'three'
import type { Anim, BandPoint } from '../anim'
import type { Driver } from './rig'
import type { Pose } from '../skeleton'

/**
 * Equipment shown with the 3D figure: a dumbbell in each hand, or a
 * resistance band between hands and feet (or looped around the thighs).
 * Rebuilt from the posed skeleton every frame.
 */

const BAND_R = 0.55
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
  private bandMat = new THREE.MeshStandardMaterial({ color: 0xf0734a, roughness: 0.6 })
  private segGeo = new THREE.CylinderGeometry(BAND_R, BAND_R, 1, 6, 1, true)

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
      case 'rFoot': {
        // under the arch of the foot
        const s = p[0] as 'l' | 'r'
        d.partCenter(`${s}Heel`, _m)
        d.partCenter(`${s}Toe`, out).add(_m).multiplyScalar(0.5)
        const S = s === 'l' ? 'L' : 'R'
        const ank = d.bone(`${S}_Foot`).getWorldPosition(_m)
        return out.addScaledVector(out.clone().sub(ank).normalize(), 3)
      }
      case 'lToe':
      case 'rToe':
        return d.partCenter(p, out)
      case 'lKnee':
      case 'rKnee':
        return d.partCenter(p, out)
      default:
        return d.bone('R_Toe0').getWorldPosition(out)
    }
  }

  private seg(i: number, a: THREE.Vector3, b: THREE.Vector3) {
    let m = this.segs[i]
    if (!m) {
      m = new THREE.Mesh(this.segGeo, this.bandMat)
      m.castShadow = true
      this.segs[i] = m
      this.root.add(m)
    }
    m.visible = true
    const len = a.distanceTo(b)
    m.position.copy(a).add(b).multiplyScalar(0.5)
    m.scale.set(1, Math.max(0.01, len), 1)
    m.quaternion.setFromUnitVectors(Y, _m.copy(b).sub(a).divideScalar(len || 1))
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
      for (let i = 0; i < ring.length; i++) this.seg(k++, ring[i], ring[(i + 1) % ring.length])
    } else {
      for (const [p, q] of this.pairs(anim, pose, flip)) this.seg(k++, this.point(d, p, _a), this.point(d, q, _b))
    }
    for (; k < this.segs.length; k++) this.segs[k].visible = false
  }

  dispose() {
    this.segGeo.dispose()
    this.bandMat.dispose()
    this.root.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && m.geometry !== this.segGeo) {
        m.geometry.dispose()
        ;(m.material as THREE.Material).dispose()
      }
    })
  }
}
