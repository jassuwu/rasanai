import * as THREE from 'three/webgpu'
import {
  Fn, attribute, cameraPosition, cross, diffuseColor, dot, exp, float, instanceIndex, int, ivec2, max, mix, modelWorldMatrixInverse, normalize,
  positionPrevious, positionViewDirection, smoothstep, textureLoad, transformNormalToView, uniform, varying, vec3, vec4, vertexIndex, positionWorld, modelWorldMatrix,
} from 'three/tsl'
import { clamp, drift, random, smooth } from '@core/feel'
import type { Stage } from '@core/stage'
import type { Head } from './face.ts'

/**
 * Real strands. Each is a chain of points combed over the head once, drawn as a ribbon that always turns to face the
 * eye. The mass moves with the head and trails it a little; a few loose locks are simulated and carry their hairs along.
 */
const N = 16            // points along a strand
const PER_ROW = 128
export const LOCKS = 30

export interface Hair {
  mesh: THREE.Mesh
  /** Fewer, thicker hairs while the window's picture is drawn. */
  distant(on: boolean): void
  /** World: what the loose hair may not pass through. */
  solids: { a: THREE.Vector3; b: THREE.Vector3; r: number }[]
  /** Someone breathes on it. */
  breath: THREE.Vector3
  wind: number
  /** 1 while the head holds itself up, right under the tubes: their light then lies flat on it, and would turn it grey. */
  upright: { value: number }
  /** 0..1, what sleep does to hair: flat on the side that lay on you, ends that stick out, a few strands left across the face. */
  mess: { value: number }
  update(dt: number, t: number): void
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

/** How far the head reaches in every direction, read off the real mesh, then ironed. */
function skullOf(head: Head) {
  const W = 72, H = 40
  const field = new Float32Array(W * H)
  const g = head.person.parts.head.geometry
  const p = g.getAttribute('position')
  const eyes = head.person.parts.eyes.geometry
  eyes.computeBoundingBox()
  const m = eyes.boundingBox!.getCenter(V())
  const c = V(0, m.y + 0.022, m.z - 0.092)
  const v = V()
  const put = (x: number, y: number, r: number) => { const i = ((x % W) + W) % W + W * clamp(y, 0, H - 1); if (r > field[i]) field[i] = r }
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p as any, i).sub(c)
    // body space looks along +z, ours along -z
    v.x = -v.x; v.z = -v.z
    const r = v.length()
    if (r > 0.17 || v.y < -0.11) continue
    const a = Math.atan2(v.x, v.z), e = Math.asin(clamp(v.y / r, -1, 1))
    const x = Math.round((a / (Math.PI * 2) + 0.5) * W), y = Math.round((e / Math.PI + 0.5) * (H - 1))
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(x + dx, y + dy, r)
  }
  for (let i = 0; i < field.length; i++) if (!field[i]) field[i] = 0.1
  for (let pass = 0; pass < 5; pass++) {
    const old = field.slice()
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy; if (yy < 0 || yy >= H) continue; s += old[((x + dx + W) % W) + W * yy]; n++ }
      field[x + W * y] = s / n
    }
  }
  return (d: THREE.Vector3) => {
    const l = d.length() || 1e-6
    const u = (Math.atan2(d.x, d.z) / (Math.PI * 2) + 0.5) * W, w = (Math.asin(clamp(d.y / l, -1, 1)) / Math.PI + 0.5) * (H - 1)
    const x = Math.floor(u), y = Math.min(H - 2, Math.floor(w)), fx = u - x, fy = w - y
    const at = (i: number, j: number) => field[((i % W) + W) % W + W * j]
    return (at(x, y) * (1 - fx) + at(x + 1, y) * fx) * (1 - fy) + (at(x, y + 1) * (1 - fx) + at(x + 1, y + 1) * fx) * fy
  }
}

export interface HairOptions { count: number; colour: [number, number, number]; part: number; seed?: string }

export function hair(st: Stage, head: Head, o: HairOptions): Hair {
  const r = random(o.seed ?? 'hair')
  const skull = skullOf(head)
  const total = o.count
  const rows = Math.ceil(total / PER_ROW)
  const data = new Float32Array(PER_ROW * N * rows * 4)
  const info = new Float32Array(total * 4)      // shade, buried, lock (-1 none), width
  const outer = new Float32Array(total * 3)     // which way is out of the head here
  const locks: { rest: THREE.Vector3[]; p: THREE.Vector3[]; q: THREE.Vector3[]; seg: number; near: number }[] = []

  const p = V(), d = V(), f = V(), n = V(), t = V(), prev = V()
  /** The way a comb would go from here. */
  const comb = (at: THREE.Vector3, layer: number, out: THREE.Vector3) => {
    const side = at.x - o.part * smooth(at.z, 0.1, -0.02)
    // A clean line at the forehead that forgets itself towards the crown, where hair simply goes back.
    // Every hair still knows which side it is on, or it would wander back and forth across the line.
    const sure = 0.5 * (1 - smooth(at.z, 0.0, 0.05)), s = (side < 0 ? -1 : 1) * (sure + (1 - sure) * Math.min(1, Math.abs(side) / (0.004 + 0.03 * smooth(at.z, -0.075, 0.015))))
    const top = smooth(at.y, 0.02, 0.085)
    const front = smooth(at.z, 0.0, -0.08)
    // away from the parting, over the ear, then back to the nape
    out.set(s * (1.15 * top + 0.12), -1.0 + 0.5 * top, (0.42 + front * 0.5 + layer * 0.1) * (1 - 0.85 * (at.x < 0 ? smooth(at.z, 0.03, -0.03) * smooth(at.y, 0.055, 0.005) : 0)))   // on the far cheek it hangs, over the ear
    if (at.y < -0.02) out.x -= s * smooth(at.y, -0.02, -0.09) * 0.55
    return out
  }
  const hairline = (q: THREE.Vector3) => {
    // -z is the face. Hair starts above the brow, dips at the temples, runs in front of the ear and round behind it.
    const a = Math.atan2(Math.abs(q.x), -q.z)               // 0 in front, pi behind
    const e = Math.atan2(q.y, Math.hypot(q.x, q.z))
    const line = a < 0.5 ? 0.52 - 0.04 * a : a < 1.1 ? 0.5 - (a - 0.5) * 0.62 : a < 1.45 ? 0.128 - (a - 1.1) * 1.1 : a < 2.0 ? -0.257 - (a - 1.45) * 0.6 : -0.58
    return e - line + Math.sin(a * 23) * 0.012 + Math.sin(a * 61) * 0.008
  }

  // --- roots: even over the scalp, a little denser along the edges you can see
  const root = () => {
    for (;;) {
      const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u)
      p.set(s * Math.sin(a), u, s * Math.cos(a))
      const h = hairline(p)
      if (h < 0) continue
      if (h < 0.05 && r() > h / 0.05 * 0.85 + 0.15) continue
      // the parting itself: a clean narrow line of scalp
      const rr = skull(p)
      const x = p.x * rr - o.part * smooth(p.z * rr, 0.1, -0.02)
      if (p.y > 0.3 && p.z * rr < 0.055 && Math.abs(x + Math.sin(p.z * 90) * 0.0007) < 0.0011) continue
      return p
    }
  }
  // Hair lies in clumps. Every root leans toward the nearest of these.
  const GUIDES = 1100
  const centres = Array.from({ length: GUIDES }, () => root().clone())
  // for each: where it runs, which way is out, which way is beside it, and how high it lies
  const run = new Float32Array(GUIDES * N * 3), out3 = new Float32Array(GUIDES * N * 3), beside = new Float32Array(GUIDES * N * 3), height = new Float32Array(GUIDES), reach = new Float32Array(GUIDES)
  const near = new Float32Array(GUIDES * 3)
  centres.forEach((c, i) => near.set([c.x, c.y, c.z], i * 3))
  // Sorted into drawers a seventh across, so that nobody has to ask all of them forty thousand times.
  const D = 16, drawer = (v: number) => Math.min(D - 1, Math.max(0, ((v + 1.15) * 7) | 0)), drawers: number[][] = Array.from({ length: D * D * D }, () => [])
  centres.forEach((c, i) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let e = -1; e <= 1; e++) { const x = ((c.x + 1.15) * 7 | 0) + a, y = ((c.y + 1.15) * 7 | 0) + b, z = ((c.z + 1.15) * 7 | 0) + e; if (x >= 0 && y >= 0 && z >= 0 && x < D && y < D && z < D) drawers[x + D * (y + D * z)].push(i) } })
  const all = centres.map((_, i) => i)
  const nearest = (q: THREE.Vector3) => {
    let best = 9, bi = 0
    const look = (list: number[]) => { for (let n = 0; n < list.length; n++) { const j = list[n] * 3, x = near[j] - q.x, y = near[j + 1] - q.y, z = near[j + 2] - q.z, w = x * x + y * y + z * z; if (w < best) { best = w; bi = list[n] } } }
    look(drawers[drawer(q.x) + D * (drawer(q.y) + D * drawer(q.z))])
    if (best > 1 / 49) { best = 9; look(all) }
    return bi
  }
  const bend = (q: THREE.Vector3, k: number) => q.set(
    q.x + (Math.sin(q.y * 61 + Math.sin(q.z * 47) * 1.7) + 0.5 * Math.sin(q.y * 133 + q.z * 90)) * k,
    q.y,
    q.z + (Math.sin(q.y * 53 + Math.sin(q.x * 71) * 1.9 + 2) + 0.5 * Math.sin(q.y * 121 + q.x * 110)) * k)
  const pts = Array.from({ length: N }, () => V())
  /**
   * Hair travels in company. Most of it is not combed but follows its guide, in the guide's own frame: a root further
   * along starts further along, a root beside it runs beside it and closes in, and each has its own small waywardness.
   */
  const ride = (c: number, layer: number, L: number) => {
    const j = c * N * 3, rr = skull(p) + 0.0004
    const dx = p.x * rr - run[j], dy = p.y * rr - run[j + 1], dz = p.z * rr - run[j + 2], step = reach[c] / (N - 1)
    const ahead = (dx * (run[j + 3] - run[j]) + dy * (run[j + 4] - run[j + 1]) + dz * (run[j + 5] - run[j + 2])) / (step * step)
    const wide = dx * beside[j] + dy * beside[j + 1] + dz * beside[j + 2], scale = L / reach[c]
    const wob = r() * 6.28, freq = (30 + r() * 26) * L, amp = 0.0009 * (0.5 + r()), curl = (r() - 0.5) * 0.004, over = (layer - height[c]) * 0.0085
    for (let k = 0; k < N; k++) {
      const u = k / (N - 1), f = clamp(k * scale + ahead * (1 - u * 0.4), -1, N - 1.001), i = Math.max(0, Math.floor(f)), w = f - i, q = j + i * 3
      const x = Math.min(1, Math.max(0, (u - 0.02) / 0.73)), close = 1 - x * x * (3 - 2 * x) * 0.7
      const s1 = wide * close + Math.sin(u * freq * 12 + wob) * amp * u + curl * u * u, n1 = over * Math.min(1, u * 2.4) + Math.cos(u * freq * 9 + wob * 2) * amp * u * 0.6
      pts[k].set(
        run[q] + (run[q + 3] - run[q]) * w + beside[q] * s1 + out3[q] * n1,
        run[q + 1] + (run[q + 4] - run[q + 1]) * w + beside[q + 1] * s1 + out3[q + 1] * n1,
        run[q + 2] + (run[q + 5] - run[q + 2]) * w + beside[q + 2] * s1 + out3[q + 2] * n1)
    }
    return { layer, lock: -1, stray: false, fine: false, L, tone: clamp(r() * 0.62 + (Math.sin(c * 12.9) * 0.5 + 0.5) * 0.38) }
  }
  /** One nearly straight fine hair that goes back from the forehead, or lies across the parting to the wrong side. */
  const fine = (front: boolean) => {
    const L = front ? 0.03 + r() * 0.05 : 0.05 + r() * 0.08
    if (front) for (;;) { const a = (r() * 2 - 1) * 1.25, e = 0.2 + r() * 0.5; p.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); const h = hairline(p); if (h > -0.17 && h < 0.03 && r() < 1 + h * 5) break }
    else { const z = -0.085 + r() * 0.09, x = o.part * smooth(z, 0.1, -0.02) + (r() - 0.5) * 0.01; p.set(x, Math.sqrt(Math.max(1e-4, 0.0121 - x * x - z * z)), z).normalize() }
    const s = Math.sign(p.x * 0.1 - o.part) || 1, go = r() - 0.5, up = front ? 0.0015 + r() * r() * 0.01 : 0.0085 + r() * 0.003, curve = (r() - 0.5) * 0.7
    p.multiplyScalar(skull(p) + 0.0003)
    d.set(front ? s * (0.35 + Math.abs(p.x) * 6) + go * 0.7 : (r() < 0.5 ? -1 : 1) * (0.9 + r() * 0.5), front ? -Math.abs(p.x) * 9 * smooth(0.07, 0.0, p.y) : 0, front ? 1 : 0.35 + go * 0.5)
    for (let k = 0; k < N; k++) {
      const u = k / (N - 1)
      pts[k].copy(p)
      n.copy(p).normalize(); d.addScaledVector(n, -d.dot(n)).normalize()
      d.addScaledVector(f.crossVectors(n, d), curve / N).normalize()
      p.addScaledVector(d, L / (N - 1))
      p.setLength(skull(p) + 0.0003 + up * Math.sin(Math.min(1, u * 1.3) * Math.PI * 0.5))
    }
    return { layer: 0, lock: -1, stray: false, fine: true, L, tone: 0.2 + r() * 0.5 }
  }
  const place = (i: number, guide = -1) => {
    const lockish = guide < 0 && i < total * 0.085
    const stray = guide < 0 && !lockish && r() < 0.085
    let L = 0.2 + r() * 0.05, layer = Math.pow(r(), 0.7), lock = -1, clump = -1, aside = (r() - 0.5) * 0.22
    // The last few are what keeps a head from being a helmet: fine hair in front of the hairline, and hairs that crossed the parting.
    if (guide < 0 && i >= total * 0.978) return fine(i >= total * 0.982)
    if (guide >= 0) { p.copy(centres[guide]); layer = 0.6 + r() * 0.4; aside = (r() - 0.5) * 0.3 } else root()
    if (lockish) {
      // front locks: from beside the parting and the temples, loose over the cheek and into the scarf
      lock = Math.floor((i / (total * 0.085)) * LOCKS)
      const lr = random('lock' + lock)
      const side = lock % 3 === 0 ? -1 : 1
      const a = side < 0 ? -(0.5 + lr() * 0.79) : 0.34 + lr() * 0.95, e = 0.95 - Math.abs(a) * 0.44 + lr() * 0.14
      p.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e))
      p.x += (r() - 0.5) * 0.12; p.y += (r() - 0.5) * 0.09; p.z += (r() - 0.5) * 0.12
      p.normalize()
      L = 0.2 + lr() * 0.085 + r() * 0.012
      layer = 0.75 + r() * 0.25
    } else if (guide < 0) {
      const bi = nearest(p)
      clump = bi
      layer = clamp(layer + (Math.sin(bi * 7.3) * 0.22))
    }
    if (clump >= 0 && !stray) return ride(clump, layer, L)
    const rr = skull(p)
    // Flat beside the parting. Hair that stands up there makes a step that catches the light like a seam.
    const calm = 0.42 + 0.58 * smooth(Math.abs(p.x * rr - o.part), 0.003, 0.04)
    const lift0 = (0.0012 + layer * 0.0035) * calm, lift1 = 0.003 + layer * 0.0155 * (0.4 + 0.6 * calm)
    n.copy(p)
    p.multiplyScalar(rr + 0.0004)
    const seg = L / (N - 1)
    const wob = r() * 6.28, freq = 30 + r() * 26, amp = (stray ? 0.004 : 0.0009) * (0.5 + r()), curl = r() - 0.5
    pts[0].copy(p)
    d.copy(n).multiplyScalar(0.5).add(comb(p, layer, t).normalize()).normalize()
    for (let k = 1; k < N; k++) {
      const u = k / (N - 1)
      // follow the comb along a shell that rises as the hair gathers body
      n.copy(p).normalize()
      comb(p, layer, t)
      t.addScaledVector(n, -t.dot(n)).normalize()
      t.addScaledVector(f.crossVectors(n, t), aside).normalize()
      d.lerp(t, 0.45).normalize()
      if (lock >= 0 && u > 0.3) d.lerp(t.set(d.x * 0.25, -1, -0.12), smooth(u, 0.25, 0.8) * 0.5).normalize()
      p.addScaledVector(d, seg)
      if (stray) p.addScaledVector(n, seg * 0.12 * Math.sin(u * 5 + wob))
      const want = skull(p) + (lift0 + (lift1 - lift0) * smooth(u, 0, 0.45)) + (stray ? u * 0.012 : 0)
      const have = p.length()
      const hold = lock >= 0 ? (have < want ? 1 : 0.1 * (1 - u)) : p.y > -0.075 ? 1 : 0.25
      p.multiplyScalar((have + (want - have) * hold) / have)
      // below the ears it is gathered into the scarf
      if (lock < 0 && p.y < -0.06) { const k2 = smooth(p.y, -0.06, -0.14) * 0.2; p.x -= p.x * k2; p.z += (0.03 - p.z) * k2 }
      t.crossVectors(d, n)
      pts[k].copy(p).addScaledVector(t, Math.sin(u * freq * L * 12 + wob) * amp * u + curl * 0.004 * u * u).addScaledVector(n, Math.cos(u * freq * L * 9 + wob * 2) * amp * u * 0.6)
      bend(pts[k], 0.0021 * smooth(u, 0.05, 0.6))
    }
    return { layer, lock, stray, fine: false, L, tone: clamp(r() * 0.62 + (clump >= 0 ? (Math.sin(clump * 12.9) * 0.5 + 0.5) * 0.38 : r() * 0.38)) }
  }

  for (let c = 0; c < GUIDES; c++) {
    const g = place(0, c)
    height[c] = g.layer; reach[c] = g.L
    for (let k = 0; k < N; k++) {
      const j = (c * N + k) * 3
      d.subVectors(pts[Math.min(k + 1, N - 1)], pts[Math.max(k - 1, 0)]).normalize()
      n.copy(pts[k]).normalize(); n.addScaledVector(d, -n.dot(d)).normalize(); t.crossVectors(d, n)
      run.set([pts[k].x, pts[k].y, pts[k].z], j); out3.set([n.x, n.y, n.z], j); beside.set([t.x, t.y, t.z], j)
    }
  }

  // --- the locks' own spines first, so their hairs can be told apart from them
  for (let l = 0; l < LOCKS; l++) {
    // the middle hair of the lock
    const keep = Array.from({ length: N }, () => V())
    let count = 0
    const from = Math.ceil((l / LOCKS) * total * 0.085)
    for (let j = 0; j < 24; j++) { place(Math.min(from + j, Math.floor(total * 0.085) - 1)); for (let k = 0; k < N; k++) keep[k].add(pts[k]); count++ }
    for (const k of keep) k.multiplyScalar(1 / count)
    let len = 0
    for (let k = 1; k < N; k++) len += keep[k].distanceTo(keep[k - 1])
    locks.push({ rest: keep.map((k) => k.clone()), p: keep.map((k) => k.clone()), q: keep.map((k) => k.clone()), seg: len / (N - 1), near: 0 })
  }
  for (let i = 0; i < total; i++) {
    const s = place(i)
    const lk = s.lock >= 0 ? locks[s.lock] : null
    for (let k = 0; k < N; k++) {
      const o4 = (Math.floor(i / PER_ROW) * PER_ROW * N + (i % PER_ROW) * N + k) * 4
      const u = k / (N - 1)
      if (lk) {
        // stored relative to the spine, and drawn together toward the tip
        pts[k].sub(lk.rest[k]).multiplyScalar(1 - 0.24 * smooth(u, 0.15, 1))
      }
      data[o4] = pts[k].x; data[o4 + 1] = pts[k].y; data[o4 + 2] = pts[k].z
      // how freely this point trails the head
      data[o4 + 3] = (s.stray ? 1.6 : 0.55 + s.layer * 0.45) * u * u
    }
    const mid = lk ? lk.rest[3] : pts[4]
    n.copy(mid).normalize()
    outer.set([n.x, n.y, n.z], i * 3)
    info[i * 4] = s.tone
    info[i * 4 + 1] = lk ? 0.12 : s.stray || s.fine ? 0 : 1 - s.layer
    info[i * 4 + 2] = s.fine ? -3 : s.lock
    info[i * 4 + 3] = (s.fine ? 0.4 + r() * 0.3 : s.stray ? 0.55 : 0.8 + r() * 0.45)
  }
  across()
  /**
   * The strands that sleep leaves across a face. They lie on the skin itself, so they follow the real surface, and they
   * take the place of a few hairs nobody will miss. Lock -2: nothing to see until there has been any sleep.
   */
  function across() {
    const g = (head.person.parts.head.userData.whole ?? head.person.parts.head.geometry) as THREE.BufferGeometry, P = g.getAttribute('position'), m = head.person.parts.eyes.geometry.boundingBox!.getCenter(V())
    const S = 0.004, W = 50, front = new Float32Array(W * W).fill(-9)
    // body space to ours: x and z turn round
    for (let i = 0; i < P.count; i++) { const x = Math.round(-P.getX(i) / S + W / 2), y = Math.round((P.getY(i) - m.y - 0.022) / S + W / 2), z = P.getZ(i) - m.z + 0.092; if (x >= 0 && y >= 0 && x < W && y < W) front[x + y * W] = Math.max(front[x + y * W], z) }
    const skin = (x: number, y: number) => { const cx = x / S + W / 2, cy = y / S + W / 2; let sum = 0, n = 0; for (let j = Math.floor(cy) - 1; j <= cy + 2; j++) for (let i = Math.floor(cx) - 1; i <= cx + 2; i++) { const f = front[clamp(i, 0, W - 1) + clamp(j, 0, W - 1) * W]; if (f > 0) { const w = 1 / (0.2 + (i - cx) ** 2 + (j - cy) ** 2); sum += f * w; n += w } } return n ? sum / n : 0.05 }
    // From the parting over the brow and down past the eye; a thinner one closer in; one stuck to the cheek; one on the other temple.
    const ways: [hairs: number, spread: number, ...at: number[][]][] = [
      [24, 0.0035, [-0.02, 0.083], [-0.036, 0.05], [-0.05, 0.012], [-0.05, -0.03], [-0.036, -0.062], [-0.024, -0.082]],
      [9, 0.003, [-0.012, 0.08], [-0.022, 0.052], [-0.03, 0.028], [-0.045, -0.008], [-0.058, -0.05], [-0.05, -0.085]],
      [7, 0.002, [-0.068, 0.022], [-0.062, -0.012], [-0.047, -0.034], [-0.03, -0.048], [-0.016, -0.058], [-0.008, -0.06]],
      [12, 0.004, [0.008, 0.083], [0.03, 0.062], [0.05, 0.035], [0.062, 0.0], [0.066, -0.04], [0.06, -0.08]],
    ]
    let i = Math.ceil(total * 0.09)
    for (const [hairs, spread, ...at] of ways) {
      const way = new THREE.CatmullRomCurve3(at.map(([x, y]) => V(x, y, 0)))
      for (let h = 0; h < hairs; h++, i++) {
        const dx = (r() - 0.5) * 2 * spread, dy = (r() - 0.5) * spread, end = 0.72 + r() * 0.28, fan = 1 + r() * 1.6, w1 = r() * 6, b = r()
        for (let k = 0; k < N; k++) {
          const u = k / (N - 1), o4 = (Math.floor(i / PER_ROW) * PER_ROW * N + (i % PER_ROW) * N + k) * 4
          way.getPoint(u * end, p)
          p.x += dx * (0.35 + u * fan) + Math.sin(u * 7 + w1) * 0.0007; p.y += dy + Math.cos(u * 6 + w1) * 0.0006
          // lying on the skin, with a slack place here and there
          const off = 0.0011 + b * 0.0012 + Math.max(0, Math.sin(u * 5.5 + w1)) * 0.0028 * b
          data[o4] = p.x; data[o4 + 1] = p.y; data[o4 + 2] = -(skin(p.x, p.y) + off); data[o4 + 3] = 0.12 * u
          if (k === 5) outer.set([p.x * 4, 0.1, -0.9], i * 3)
        }
        info[i * 4] = 0.25 + r() * 0.5; info[i * 4 + 1] = 0; info[i * 4 + 2] = -2; info[i * 4 + 3] = 0.75 + r() * 0.35
      }
    }
  }
  void prev

  const chart = new THREE.DataTexture(data, PER_ROW * N, rows, THREE.RGBAFormat, THREE.FloatType)
  chart.needsUpdate = true
  const spine = new Float32Array(N * LOCKS * 2 * 4)       // now, and a frame ago
  const spines = new THREE.DataTexture(spine, N, LOCKS * 2, THREE.RGBAFormat, THREE.FloatType)

  const lag = uniform(V()), lagWas = uniform(V()), stir = uniform(0), width = uniform(0.000205), pixel = uniform(0.0007)
  const material = new HairMaterial()
  material.name = 'hair'
  material.side = THREE.DoubleSide
  const I: any = attribute('info', 'vec4'), O: any = attribute('outer', 'vec3')
  const row = int(instanceIndex), col: any = int(vertexIndex).div(2), edge = float(int(vertexIndex).mod(2)).mul(2).sub(1)
  const lockId = I.z, upright = uniform(1), mess = uniform(0), lain: any = float(lockId.lessThan(-1.5).and(lockId.greaterThan(-2.5))), loose: any = float(lockId.greaterThan(-1.5))
  const load = (k: any, was: boolean): any => {
    const q: any = textureLoad(chart, ivec2(row.mod(PER_ROW).mul(N).add(k), row.div(PER_ROW)))
    const s: any = textureLoad(spines, ivec2(k, int(max(lockId, 0)).add(was ? LOCKS : 0)))
    const free = q.xyz.add((was ? lagWas : lag).mul(q.w))
    // Held up, hair lies closer than it does heaped on a shoulder; closest of all where it was slept on. Some ends stand off.
    const u = float(k).div(N - 1), left = smoothstep(0.02, -0.045, q.x).mul(smoothstep(-0.14, -0.05, q.y))
    const sink = float(1).sub(I.y).mul(0.0085).add(0.0055).mul((upright as any).mul(0.54).add((mess as any).mul(upright).mul(left).mul(0.42))).mul(smoothstep(0, 0.3, u))
    const stands = smoothstep(0.965, 0.985, I.x.mul(917.3).fract()).mul((mess as any).mul(0.022).add(0.007)).mul(upright).mul(u).mul(u)
    return mix(free, q.xyz.add(s.xyz), float(lockId.greaterThan(-0.5))).add(O.mul(stands.sub(sink)).mul(loose))
  }
  const vT = varying(vec3(0), 'hairT') as any, vU = varying(float(0), 'hairU') as any, vE = varying(float(0), 'hairE') as any, vO = varying(vec3(0), 'hairO') as any, vI = varying(vec4(0), 'hairI') as any
  const build = (scale: number) => Fn(() => {
    const k = col.toVar()
    const a = load(max(k.sub(1), 0), false).toVar(), b = load(k, false).toVar(), c = load(k.add(1).min(N - 1), false).toVar()
    const T: any = normalize(c.sub(a)).toVar()
    const eye: any = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz
    const look: any = eye.sub(b)
    const side = normalize(cross(T, look)).toVar()
    const u = float(k).div(N - 1)
    // never thinner than the eye can hold on to, tapering to a point at the end
    const w = max(width.mul(I.w), pixel.mul(look.length()).mul(0.46)).mul(scale).mul(mix(float(1), mess as any, lain)).mul(smoothstep(1.02, 0.7, u).mul(0.8).add(0.2)).mul(smoothstep(-0.05, 0.1, u).mul(0.4).add(0.6))
    vT.assign(T); vU.assign(u); vE.assign(edge); vO.assign(O); vI.assign(I)
    positionPrevious.assign(load(k, true).add(side.mul(edge).mul(w)))
    return b.add(side.mul(edge).mul(w))
  })()
  void stir
  material.positionNode = build(1)
  material.setup_ = { T: vT, u: vU, e: vE, out: vO, info: vI, colour: o.colour, upright }
  material.dress()

  const strip = (count: number) => {
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * 2 * 3).fill(0.577), 3))
    const idx: number[] = []
    for (let k = 0; k < N - 1; k++) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2)
    g.setIndex(idx)
    g.setAttribute('info', new THREE.InstancedBufferAttribute(info, 4))
    g.setAttribute('outer', new THREE.InstancedBufferAttribute(outer, 3))
    g.instanceCount = count
    g.boundingSphere = new THREE.Sphere(V(), 0.4)
    return g
  }
  // Order the crowd so that any first slice of it is still a whole head of hair.
  const mesh = new THREE.Mesh(strip(total), material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  head.crown.add(mesh)
  // The lamp and the window see fewer, thicker hairs.
  const geo = mesh.geometry as THREE.InstancedBufferGeometry
  const thin = (on: boolean) => { geo.instanceCount = on ? Math.round(total * 0.34) : total }
  mesh.onBeforeShadow = () => thin(true)
  mesh.onAfterShadow = () => thin(false)

  const solids: Hair['solids'] = []
  const inv = new THREE.Matrix4(), g = V(), vel = V(), was = V(), wasV = V(), soft = V(), softV = V(), w1 = V(), w2 = V(), w3 = V(), qi = new THREE.Quaternion(), local: { a: THREE.Vector3; b: THREE.Vector3; r: number }[] = []
  const breath = V(0, 0, 0)
  let primed = false
  const h: Hair = {
    mesh, solids, breath, wind: 0, upright, mess,
    distant(on) { thin(on); width.value = on ? 0.0005 : 0.000205 },
    update(dt, time) {
      const crown = head.crown
      pixel.value = (2 * Math.tan((st.camera.fov * Math.PI) / 360)) / Math.max(400, st.canvas.height * 0.8)
      crown.updateMatrixWorld(true)
      inv.copy(crown.matrixWorld).invert()
      qi.setFromRotationMatrix(inv)
      // --- the mass trails the head: a soft spring hung on its acceleration
      w1.setFromMatrixPosition(crown.matrixWorld)
      if (!primed) was.copy(w1)
      vel.subVectors(w1, was).divideScalar(Math.max(dt, 1e-3)); was.copy(w1)
      w2.subVectors(vel, wasV).multiplyScalar(-0.012); wasV.copy(vel)
      const wW = 2 * Math.PI * 2.6
      softV.addScaledVector(soft, -wW * wW * dt).addScaledVector(softV, -2 * wW * 0.42 * dt).addScaledVector(w2, 1 / Math.max(dt, 1e-3) * dt)
      soft.addScaledVector(softV, dt)
      if (soft.length() > 0.012) soft.setLength(0.012)
      lagWas.value.copy(lag.value)
      lag.value.copy(soft).applyQuaternion(qi)
      lag.value.x += drift(time * 0.5, 3) * 0.0005 + drift(time * 2.1, 9) * 0.003 * h.wind
      lag.value.z += drift(time * 0.45, 5) * 0.0004 + drift(time * 1.9, 11) * 0.003 * h.wind

      // --- loose locks, in the head's own frame so that they never lose it
      g.set(0, -9.8, 0).applyQuaternion(qi)
      w3.copy(vel).applyQuaternion(qi)
      while (local.length < solids.length) local.push({ a: V(), b: V(), r: 0 })
      for (let i = 0; i < solids.length; i++) { local[i].a.copy(solids[i].a).applyMatrix4(inv); local[i].b.copy(solids[i].b).applyMatrix4(inv); local[i].r = solids[i].r }
      spine.copyWithin(N * LOCKS * 4, 0, N * LOCKS * 4)
      const steps = primed ? 1 : 140
      for (let sub = 0; sub < steps; sub++) for (let l = 0; l < locks.length; l++) {
        const L = locks[l]
        for (let k = 1; k < N; k++) {
          const a = L.p[k], b = L.q[k], u = k / (N - 1)
          const damping = primed ? 0.93 : 0.86
          w1.subVectors(a, b).multiplyScalar(damping)
          b.copy(a)
          a.add(w1).addScaledVector(g, dt * dt * 0.55)
          if (primed) a.addScaledVector(w3, -dt * 0.05 * u)
          // it remembers how it was combed, mostly near the root
          w2.copy(L.rest[k]).sub(a)
          a.addScaledVector(w2, 0.3 * (1 - u) ** 2 + 0.006)
          a.addScaledVector(breath, dt * dt * u * u * (k > 6 ? 1 : 0))
          if (h.wind > 0.001) { a.x += drift(time * 1.7 + l, 20 + l) * h.wind * 0.0006 * u; a.z += drift(time * 1.3 + l, 40 + l) * h.wind * 0.0006 * u }
        }
        for (let it = 0; it < 3; it++) {
          for (let k = 1; k < N; k++) {
            const a = L.p[k - 1], b = L.p[k]
            w1.subVectors(b, a)
            const len = w1.length() || 1e-6
            b.addScaledVector(w1, (L.seg - len) / len * (k === 1 ? 1 : 0.8))
            if (k > 1) a.addScaledVector(w1, -(L.seg - len) / len * 0.2)
          }
          for (let k = 2; k < N; k++) {
            const a = L.p[k]
            const want = skull(a) + 0.0055, have = a.length()
            if (have < want && a.y > -0.1) a.multiplyScalar(1 + ((want - have) / have) * 0.7)
            for (let i = 0; i < local.length; i++) push(a, local[i].a, local[i].b, local[i].r)
          }
        }
      }
      for (let l = 0; l < locks.length; l++) for (let k = 0; k < N; k++) { const j = (l * N + k) * 4, a = locks[l].p[k]; spine[j] = a.x; spine[j + 1] = a.y; spine[j + 2] = a.z }
      if (!primed) spine.copyWithin(N * LOCKS * 4, 0, N * LOCKS * 4)
      spines.needsUpdate = true
      primed = true
    },
  }
  return h
}
const ab = V(), ap = V()
function push(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  ab.subVectors(b, a); ap.subVectors(p, a)
  const t = clamp(ap.dot(ab) / Math.max(ab.lengthSq(), 1e-9))
  ap.copy(p).sub(ab.multiplyScalar(t).add(a))
  const d = ap.length()
  if (d < r && d > 1e-6) p.addScaledVector(ap, (r - d) / d)
}

// ---------- light ----------

/** One hair answers light three times: off its scales, back out of its body in its own colour, and straight through it. */
class HairLight extends THREE.PhysicalLightingModel {
  constructor(private s: { T: any; N: any; tilt: any; bury: any; rough: any; upright: any }) { super() }
  direct({ lightDirection: L, lightColor, reflectedLight }: any) {
    const { T, N: out, tilt, bury, rough, upright } = this.s
    const Vd: any = positionViewDirection, c: any = diffuseColor.rgb
    const sL = dot(T, L).clamp(-1, 1), sV = dot(T, Vd).clamp(-1, 1)
    const tL = sL.asin(), tV = sV.asin(), h = tL.add(tV).mul(0.5)
    const lobe = (shift: any, width: any) => { const x = h.sub(shift).div(width); return exp(x.mul(x).mul(-0.5)).div(width.mul(2.5066)) }
    const lp = L.sub(T.mul(sL)), vp = Vd.sub(T.mul(sV))
    const cosPhi = dot(lp, vp).div(lp.length().mul(vp.length()).max(1e-4)).clamp(-1, 1)
    const half = cosPhi.mul(0.5).add(0.5).max(0).sqrt()
    const cosD = tL.sub(tV).mul(0.5).cos().max(0.35)
    const wrap = dot(out, L).mul(0.62).add(0.38).clamp()
    const R = lobe(tilt.add(-0.085), rough).mul(half).mul(0.011)
    const TRT = lobe(tilt.add(0.15), rough.mul(2.1)).mul(exp(cosPhi.sub(1).mul(2.6))).mul(0.15)
    const TT = lobe(tilt.add(0.04), rough.mul(2.3)).mul(exp(cosPhi.add(1).mul(-5))).mul(0.4)
    const deep = c.max(1e-4).pow(vec3(0.72))
    // light that has wandered through many hairs: soft, saturated, gone deep inside
    const many = c.mul(float(1).sub(sL.mul(sL)).max(0).sqrt()).mul(wrap).mul(0.42)
    const open = exp(bury.mul(-1.7))
    reflectedLight.directDiffuse.addAssign(many.mul(lightColor).mul(open))
    reflectedLight.directSpecular.addAssign(mix(vec3(1), deep.div(deep.r), upright.mul(0.3).add(0.5)).mul(R).mul(upright.mul(-0.6).add(0.95)).add(deep.mul(TRT.add(TT)).mul(upright.mul(-0.6).add(1))).div(cosD.mul(cosD)).mul(lightColor).mul(smoothstep(-0.35, 0.3, dot(out, L))).mul(open))
  }
}

class HairMaterial extends THREE.MeshPhysicalNodeMaterial {
  setup_: { T: any; u: any; e: any; out: any; info: any; colour: [number, number, number]; upright: any } | null = null
  private model: HairLight | null = null
  dress() {
    const { T, u, e, out, info, colour, upright } = this.setup_!
    // Seen from the front it comes out from behind the painted hairline, so it starts as dark as that.
    const shade = info.x, bury = info.y.mul(upright.mul(-0.55).add(1)).add(smoothstep(0.55, 0.1, u).mul(upright).mul(0.8))
    const T2 = transformNormalToView(T).normalize().toVar(), O2 = transformNormalToView(out).normalize().toVar()
    const a = shade.mul(91.7).fract(), b = shade.mul(37.3).fract()
    const base = vec3(...colour)
    // no two hairs the same brown, paler and drier to the tips
    let c: any = base.mul(a.mul(0.6).add(shade.mul(0.75)).add(0.36)).mul(mix(vec3(1), vec3(1.22, 1.02, 0.8), b))
    c = mix(c.mul(0.72), c.mul(vec3(1.5, 1.38, 1.2)), smoothstep(0.1, 1, u))
    // Under the tubes it is the brown of coffee, not of copper.
    c = c.mul(exp(bury.mul(-0.9))).mul(mix(vec3(1), vec3(0.4, 0.5, 0.58), upright))
    this.colorNode = c
    this.roughnessNode = float(0.55)
    this.metalnessNode = float(0)
    this.specularIntensityNode = float(0.15)
    this.aoNode = exp(bury.mul(-1.4)).mul(smoothstep(-0.05, 0.25, u).mul(0.5).add(0.5))
    // round across the ribbon, out of the head overall
    const side = cross(T2, positionViewDirection).normalize()
    const round = O2.add(side.mul(e.mul(0.55))).add(positionViewDirection.mul(0.25))
    const Nn = round.sub(T2.mul(dot(round, T2))).normalize()
    this.normalNode = mix(O2, Nn, 0.6).normalize()
    // Look for shade a finger outside the hair, or the parting throws one half of the head into the dark.
    this.receivedShadowPositionNode = positionWorld.add(modelWorldMatrix.mul(vec4(out, 0)).xyz.mul(upright.mul(0.03)))
    this.model = new HairLight({ T: T2, N: O2, tilt: a.sub(0.5).mul(0.24), bury, rough: b.mul(0.08).add(0.1), upright })
  }
  setupLightingModel(): any { return this.model }
}

export default async function study(st: Stage, head: Head) {
  if (head.person.parts.hair) head.person.parts.hair.visible = false
  const h = hair(st, head, { count: 52000, colour: [0.062, 0.031, 0.017], part: -0.016 })
  st.scene.add(head.crown)
  return (dt: number, t: number) => h.update(dt, t)
}
