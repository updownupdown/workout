// Pre-render a still "cover" of every move on the 3D figure into public/covers/<id>.webp.
// The app shows these as list thumbnails and as the placeholder while the live
// 3D figure loads, so re-run this after changing poses or re-baking.
//
// Usage (dev server running on BASE, default http://localhost:5173/workout/):
//   node scripts/realistic/render-covers.cjs [id,id,...]
// Needs Playwright (preinstalled in the cloud container) and python3 with Pillow.
const { chromium } = require('playwright')
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const BASE = process.env.BASE || 'http://localhost:5173/workout/'
const OUT = path.join(__dirname, '../../public/covers')
const W = 480
const H = 320

/**
 * Which keyframe to show, where the automatic choice (last frame of a hold, the
 * keyframe furthest from the start of a loop) is not the most telling one.
 */
const FRAME = {
  'jumping-jacks': 1,
  'star-jacks': 1,
}

;(async () => {
  const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null
  fs.mkdirSync(OUT, { recursive: true })
  const tmp = fs.mkdtempSync('/tmp/covers-')
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })
  p.on('pageerror', (e) => console.log('pageerror', e.message))
  await p.goto(`${BASE}realistic.html?c=ava`)
  await p.waitForFunction(() => document.querySelector('.loading')?.hidden, null, { timeout: 90000 })
  await p.addStyleTag({
    content: 'html,body,#app,.stage{background:transparent!important} .top,.panel,.loading{display:none!important} .stage{position:fixed!important;inset:0!important;height:100vh!important}',
  })
  await p.evaluate(() => window.dispatchEvent(new Event('resize')))
  const ids = await p.evaluate(() => Object.keys(window.__moves))
  let n = 0
  for (const id of ids) {
    if (only && !only.has(id)) continue
    await p.evaluate(
      async ([id, frameOverride]) => {
        const r = window.__real
        const m = window.__moves[id]
        const d = r.driver
        r.autoTime = false
        r.crossfade = false
        const tempo = m.kind === 'breath' ? 4 : m.tempo
        const anim = m.anim
        r.setMove(anim, tempo)
        // Pick the time of the most telling keyframe.
        const c = d.compile(anim)
        const poses = c.poses
        const segs = anim.mode === 'loop' && !anim.closed ? poses.length : poses.length - 1
        const w = anim.beats && anim.beats.length === segs ? anim.beats : new Array(Math.max(1, segs)).fill(1)
        const total = w.reduce((a, b) => a + b, 0)
        const timeOf = (k) => (w.slice(0, k).reduce((a, b) => a + b, 0) / total) * tempo
        let t
        if (frameOverride != null) t = timeOf(frameOverride)
        else if (anim.mode === 'hold' || poses.length === 1) t = tempo + 0.01
        else {
          let best = 0
          let bestD = -1
          poses.forEach((q, k) => {
            let s = 0
            for (const key of Object.keys(q)) if (typeof q[key] === 'number') s += Math.abs(q[key] - (poses[0][key] ?? 0))
            if (s > bestD) (bestD = s), (best = k)
          })
          t = timeOf(best)
        }
        r.setTime(t)
        await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
        // Fit the camera tightly to this one pose from the player's three-quarter view.
        const THREE = window.__THREE
        d.update(anim, t, tempo)
        const box = new THREE.Box3()
        const v = new THREE.Vector3()
        for (const [mi, k] of d.sample) box.expandByPoint(d.vtx(mi, k, v))
        for (const [mi, k] of d.headSample) box.expandByPoint(d.vtx(mi, k, v))
        box.min.y = Math.min(box.min.y, 0)
        // A mat a little bigger than the figure's footprint, all of it in frame:
        // it shows at a glance whether a move is standing, kneeling or lying.
        const matW = Math.max(box.max.x - box.min.x + 40, 70)
        const mx = (box.min.x + box.max.x) / 2
        r.mat.visible = true
        r.mat.scale.x = matW / 190
        r.mat.position.x = mx
        box.expandByPoint(new THREE.Vector3(mx - matW / 2, 0, -32))
        box.expandByPoint(new THREE.Vector3(mx + matW / 2, 0, 32))
        const corners = []
        for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z))
        const cam = r.camera
        const side = d.viewOf(anim) === 'side'
        const az = side ? 0.62 : 0.42
        const dir = new THREE.Vector3(Math.sin(az), 0.42, Math.cos(az)).normalize()
        const target = box.getCenter(new THREE.Vector3())
        let dist = 400
        for (let it = 0; it < 6; it++) {
          cam.position.copy(target).addScaledVector(dir, dist)
          cam.lookAt(target)
          cam.updateMatrixWorld()
          let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
          for (const q of corners) {
            const s = q.clone().project(cam)
            x0 = Math.min(x0, s.x), x1 = Math.max(x1, s.x), y0 = Math.min(y0, s.y), y1 = Math.max(y1, s.y)
          }
          // Re-centre, then scale the distance so the pose fills ~90%.
          const mid = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, 0.5).unproject(cam)
          const ctr = target.clone().project(cam)
          const off = mid.sub(new THREE.Vector3(ctr.x, ctr.y, 0.5).unproject(cam))
          target.add(off)
          const fill = Math.max((x1 - x0) / 2, (y1 - y0) / 2) / 0.94
          dist *= fill
        }
        cam.position.copy(target).addScaledVector(dir, dist)
        r.controls.target.copy(target)
        r.controls.update()
        cam.lookAt(target)
        await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
      },
      [id, FRAME[id] ?? null],
    )
    await p.waitForTimeout(120)
    const png = path.join(tmp, `${id}.png`)
    await p.screenshot({ path: png, omitBackground: true })
    n++
  }
  await b.close()
  execFileSync('python3', ['-c', `
import sys, glob, os
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
for f in sorted(glob.glob(os.path.join(src, '*.png'))):
    im = Image.open(f).convert('RGBA').resize((${W}, ${H}), Image.LANCZOS)
    im.save(os.path.join(out, os.path.basename(f)[:-4] + '.webp'), 'WEBP', quality=80, method=6)
`, tmp, OUT])
  fs.rmSync(tmp, { recursive: true })
  console.log(`rendered ${n} covers into ${OUT}`)
  // Square, figure-first crops for small thumbnails (public/covers/tight/).
  execFileSync('python3', [path.join(__dirname, 'tight-covers.py'), process.argv[2] || ''], { stdio: 'inherit' })
})()
