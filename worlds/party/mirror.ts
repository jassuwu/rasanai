import * as THREE from 'three/webgpu'
import { clamp, damp } from '@core/feel'
import { mesh, put, slab, merge } from './geo'
import { exp, float, floor, fract, grain, hash2, mix, paint, sin, smoothstep, step as cutoff, texture, uniform, uv, vec2, vec3, type N } from './mats'
import { MIRROR, ROOM } from './plan'
import { Planar } from './planar'

const W = 134, H = 168

/**
 * A steamed mirror. Fog is a sheet of numbers on the glass: steam and breath add to it, a hand takes it away and leaves
 * streaks, and what was pushed aside gathers at the edge of the stroke and runs down.
 */
export function mirror(lamp: { bulb: any; flick: any }) {
  const root = new THREE.Group()
  const at = new THREE.Vector3(MIRROR.x, MIRROR.y, ROOM.z0 + 0.021)
  const view = new Planar(new THREE.Vector3(at.x + MIRROR.w / 2, at.y - MIRROR.h / 2, at.z), new THREE.Vector3(-MIRROR.w, 0, 0), new THREE.Vector3(0, MIRROR.h, 0), 720, 908)
  const fog = new Float32Array(W * H), wet = new Float32Array(W * H)
  const data = new Uint8Array(W * H * 4)
  const sheet = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); sheet.minFilter = sheet.magFilter = THREE.LinearFilter; sheet.needsUpdate = true
  const u = { shake: uniform(new THREE.Vector2()) }

  const m = new THREE.MeshBasicNodeMaterial({ name: 'mirror' })
  const q: N = uv(), real: N = q.mul(vec2(MIRROR.w, MIRROR.h))
  const s: N = texture(sheet, q)
  const g: N = grain(real, 0.31), g2: N = grain(real.add(0.21), 0.09), long: N = grain(real.mul(vec2(1, 0.22)), 0.2)
  // specks of toothpaste, a thumb, the silver going at the corners
  const cell: N = real.mul(31), id: N = floor(cell), jit: N = hash2(id), some: N = hash2(id.add(7.7))
  const size: N = mix(0.03, 0.1, some.y.mul(some.y))
  const dot1: N = smoothstep(size, size.mul(0.6), fract(cell).sub(jit.mul(0.7).add(0.15)).length()).mul(cutoff(some.x, float(0.16).mul(smoothstep(0.62, 0.1, q.y)).mul(smoothstep(0.35, 0.6, g.r).add(0.2)))).mul(0.7)
  const smear: N = smoothstep(0.52, 0.85, long.g).mul(0.1).add(smoothstep(0.6, 0.9, g.g).mul(0.07))
  const edge: N = smoothstep(0.03, 0.0, real.x.min(float(MIRROR.w).sub(real.x)).min(real.y).min(float(MIRROR.h).sub(real.y)).sub(g.r.mul(0.022)))
  const f: N = s.r.add(s.r.mul(float(1).sub(s.r)).mul(g2.g.sub(0.5)).mul(1.6)).clamp(0, 1)
  const beads: N = smoothstep(0.35, 0.9, s.g).mul(smoothstep(0.5, 0.72, g2.b))
  const veil: N = f.max(smear).max(dot1)
  const bend: N = vec2(g2.g.sub(0.5), g2.r.sub(0.5)).mul(beads.mul(0.02).add(f.mul(0.012))).add(u.shake.mul(sin(q.y.mul(9)).mul(0.4).add(0.6)))
  const at2: N = vec2(float(1).sub(q.x), float(1).sub(q.y)).add(bend)
  // glass is never as sharp as a render: start a little soft, end as pure light
  const sharp: N = texture(view.target.texture, at2).level(float(0.35).add(smear.mul(6))), soft: N = texture(view.target.texture, at2).level(float(3.4).add(f.mul(1.5))), mist: N = texture(view.target.texture, at2).level(5.7)
  const image: N = mix(sharp.rgb, mix(soft.rgb, mist.rgb, smoothstep(0.35, 1, f)), smoothstep(0.02, 0.35, veil.max(beads.mul(0.5))))
  // a bare bulb a hand away from a face would burn through the fog
  const calm: N = image.div(image.g.max(image.r).sub(0.5).max(0).mul(0.5).add(1))
  // fog and dust are lit by the bulb above and by the candle in the corner
  const above: N = mix(0.5, 1.25, q.y.mul(q.y)), near: N = exp(real.sub(vec2(MIRROR.w / 2 - 0.215, -0.0)).length().mul(-11))
  const dust: N = vec3(1, 0.72, 0.45).mul(above).mul(lamp.bulb).mul(0.13).add(vec3(1, 0.45, 0.14).mul(near).mul(lamp.flick).mul(0.22))
  m.colorNode = calm.mul(mix(vec3(0.86, 0.9, 0.87), vec3(0.62, 0.62, 0.62), veil)).mul(float(1).sub(edge.mul(0.75))).mul(float(1).sub(dot1.mul(0.7))).add(dust.mul(veil.add(dot1.mul(2.2)).add(0.05)))
  const frameM = paint({ color: '#5d6f63', rough: 0.4, bump: 0.06, dirt: 0.7, streak: true })
  const glass = mesh(new THREE.PlaneGeometry(MIRROR.w, MIRROR.h), m, { cast: false, receive: false, name: 'mirror' })
  glass.position.copy(at).add(new THREE.Vector3(0, 0, 0.0004))
  root.add(glass)
  view.hide.push(glass)

  // a cheap wooden frame that somebody once painted, deep enough to clear the strip along the tiles
  const back = mesh(slab(MIRROR.w + 0.004, MIRROR.h + 0.004, 0.018, 0.001), frameM); back.position.set(at.x, at.y, at.z - 0.0095); root.add(back)
  const F = 0.024, side = (len: number) => { const g = slab(len, F, 0.032, 0.005, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sign(p.getX(i)) * (p.getY(i) - F / 2)); g.computeVertexNormals(); return g }
  const w2 = MIRROR.w + F * 2, h2 = MIRROR.h + F * 2, off = F / 2 - 0.003
  const cm = mesh(merge(put(side(w2), 0, MIRROR.h / 2 + off, 0), put(side(w2), 0, -MIRROR.h / 2 - off, 0, 0, 0, Math.PI), put(side(h2), -MIRROR.w / 2 - off, 0, 0, 0, 0, Math.PI / 2), put(side(h2), MIRROR.w / 2 + off, 0, 0, 0, 0, -Math.PI / 2)), frameM, { name: 'mirror frame' })
  cm.position.set(at.x, at.y, ROOM.z0 + 0.0165); root.add(cm)

  const drips: { x: number; y: number; v: number; w: number; life: number }[] = []
  const breathing = { x: 0.5, y: 0.6, amount: 0 }
  let dirty = true, row = 0, clear = 0, held = 1
  const start = (x: number, y: number) => { if (drips.length < 14) drips.push({ x, y, v: 0, w: 0.9 + Math.random() * 0.8, life: 1 }) }

  /** Rub at u,v (0..1). `r` metres, `press` 0..1. Returns how much fog came away, for the ear. */
  function wipe(uu: number, vv: number, r: number, press: number, vx: number, vy: number) {
    const cx = uu * W, cy = vv * H, rr = (r / MIRROR.w) * W, R = Math.ceil(rr * 1.7)
    let took = 0
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(H - 1, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, cx + R); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy) / rr, i = y * W + x
      if (d < 1) {
        // skin is ridged: it clears in lines along the stroke
        const side = Math.abs(vx) + Math.abs(vy) > 1e-4 ? (dx * -vy + dy * vx) / Math.hypot(vx, vy) : dx
        const line = 0.72 + 0.28 * Math.sin(side * 2.3 + 1.3)
        const k = clamp((1 - d * d) * 1.6) * press * line, t = fog[i] * k
        // the water goes where the hand goes: what is left behind is nearly dry glass
        fog[i] -= t; took += t; wet[i] += (0.12 - wet[i]) * k * 0.7
      } else if (d < 1.35) { const k = (1.35 - d) * 1.6 * press; fog[i] = Math.max(fog[i], Math.min(0.55, fog[i] + k * 0.012)); wet[i] = Math.min(1, wet[i] + k * 0.16); if (wet[i] > 0.9 && dy < 0 && Math.random() < 0.004 * press) { start(x, y); wet[i] = 0.5 } }
    }
    dirty = true; clear = 7.5
    return took
  }

  /** Steam from the tap and breath from whoever is standing there. */
  function step(dt: number, steam: number, breath: { x: number; y: number; k: number }, rest = 0.42) {
    breathing.x = breath.x; breathing.y = breath.y
    // you wiped it to see something, so you hold your breath for a while. It comes back slowly
    clear = Math.max(0, clear - dt); held = damp(held, clear > 0 ? 0.13 : 1, clear > 0 ? 6 : 0.22, dt)
    const breathOut = breath.k * held
    // a slice of the sheet each frame is plenty, fog is slow
    const slices = 6, a = Math.floor((row / slices) * H), b = Math.floor(((row + 1) / slices) * H), d = dt * slices
    row = (row + 1) % slices
    for (let y = a; y < b; y++) {
      const v = (y + 0.5) / H
      for (let x = 0; x < W; x++) {
        const i = y * W + x, uu = (x + 0.5) / W
        // warm wet air climbs and holds to the bottom corners last
        const want = clamp(rest * (0.55 + 0.5 * (1 - v)) * (1 - 0.35 * Math.exp(-(((uu - 0.55) * 2.4) ** 2 + ((v - 0.55) * 2) ** 2))) + steam * (0.75 + 0.35 * (1 - v)))
        const bx = (uu - breath.x) * MIRROR.w, by = (v - breath.y) * MIRROR.h, puff = breathOut * Math.exp(-(bx * bx + by * by * 0.8) / 0.0085)
        const goal = Math.max(want, puff)
        const rate = goal > fog[i] ? 0.035 + steam * 0.16 + puff * 1.2 : 0.02
        fog[i] += (goal - fog[i]) * Math.min(1, rate * d); wet[i] *= 1 - Math.min(1, 0.06 * d)
        const k = i * 4; data[k] = clamp(fog[i]) * 255; data[k + 1] = clamp(wet[i]) * 255; data[k + 3] = 255
      }
    }
    for (let j = drips.length - 1; j >= 0; j--) {
      const q2 = drips[j]
      // runs, sticks, runs
      q2.v += ((Math.sin(q2.y * 0.9 + q2.x) > -0.2 ? 30 : 4) - q2.v) * dt * 3
      q2.y -= q2.v * dt; q2.x += Math.sin(q2.y * 0.31) * dt * 2.4; q2.life -= dt * 0.16
      const x = Math.round(q2.x), y = Math.round(q2.y)
      if (y < 1 || q2.life <= 0) { drips.splice(j, 1); continue }
      for (let e = -1; e <= 1; e++) { const xx = x + e; if (xx >= 0 && xx < W) { const i = y * W + xx, k = e ? 0.35 : 0.95; fog[i] *= 1 - k; wet[i] = Math.max(wet[i], e ? 0.2 : 0.55); const z = i * 4; data[z] = fog[i] * 255; data[z + 1] = wet[i] * 255 } }
    }
    dirty = false
    sheet.needsUpdate = true
  }
  /** 0 fogged .. 1 clear, over the part where a face at x,y (0..1 of the glass) is seen. */
  function face(x: number, y: number) {
    let sum = 0
    for (let j = -2; j <= 2; j++) for (let i = -1; i <= 1; i++) { const a = Math.round((x + (i * 0.035) / MIRROR.w) * W), b = Math.round((y + (j * 0.036) / MIRROR.h) * H); sum += a < 0 || b < 0 || a >= W || b >= H ? 1 : fog[b * W + a] }
    return 1 - sum / 15
  }
  function fill(rest: number) { for (let k = 0; k < 400; k++) step(1, 0, { x: 0.5, y: 0.5, k: 0 }, rest) }
  void dirty
  return { root, glass, view, u, wipe, step, fill, face, /** Keeps the glass clear for a while longer. */ keep(seconds: number) { clear = Math.max(clear, seconds) }, fog, at, clip: cm, /** Seconds left of the clear glass after a wipe. */ get clear() { return clear } }
}
export type Mirror = ReturnType<typeof mirror>
