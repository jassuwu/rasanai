import * as THREE from 'three/webgpu'
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh'
import { clamp, random, smooth } from '@core/feel'

/**
 * The sofa is a handful of sheets of cloth. Each sheet is a function from metres of cloth (s, t) to a point in the
 * room, laid out by arc length, so a finger is the same width wherever it goes. All sheets share one square atlas.
 */
export const ATLAS = 2.1 // metres of cloth along one side of the atlas

export interface Frame { p: THREE.Vector3; n: THREE.Vector3; s: THREE.Vector3; t: THREE.Vector3 }
export interface Sheet {
  name: string
  /** Where its lower corner sits in the atlas, and its size, all in metres. */
  u: number; v: number; w: number; h: number
  /** Which way the pile was brushed at the factory and by thirty years of sitting, in cloth space. */
  nap: [number, number]
  at(s: number, t: number, out: THREE.Vector3): THREE.Vector3
  frame(s: number, t: number, out?: Frame): Frame
  mesh: THREE.Mesh
  pick: THREE.Mesh
}
export interface Hit { sheet: Sheet; s: number; t: number; point: THREE.Vector3; distance: number }

export const SEAT = 0.46
export const LEFT = -0.85
export const RIGHT = 1.05
const DEPTH = 0.66
const BACK_Z = -0.3

// --- small noise for cloth that has been sat on
const table = (() => { const r = random('cloth'); return Float32Array.from({ length: 4096 }, () => r() * 2 - 1) })()
const h2 = (i: number, j: number) => table[((i * 73 + j * 151) % 4096 + 4096) % 4096]
export function noise2(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j
  const u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b)
  return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v
}
const fbm = (x: number, y: number) => noise2(x, y) * 0.6 + noise2(x * 2.1 + 7, y * 2.1) * 0.28 + noise2(x * 4.3, y * 4.3 + 3) * 0.12

// ---------- seat cushions ----------

const ROLL = 0.022
const TURN = 1.42
const EDGE = ROLL * TURN
const CORNER = 0.062

/** Distance in from the seam, and which way is out. Good for a rectangle with round corners. */
function inset(x: number, z: number, a: number, b: number, out: { d: number; nx: number; nz: number }) {
  const qx = Math.abs(x) - (a - CORNER), qz = Math.abs(z) - (b - CORNER)
  const ox = Math.max(qx, 0), oz = Math.max(qz, 0)
  const l = Math.hypot(ox, oz)
  out.d = -(l + Math.min(Math.max(qx, qz), 0) - CORNER)
  if (l > 1e-6) { out.nx = (ox / l) * Math.sign(x); out.nz = (oz / l) * Math.sign(z) } else if (qx > qz) { out.nx = Math.sign(x); out.nz = 0 } else { out.nx = 0; out.nz = Math.sign(z) }
  return out
}
const io = { d: 0, nx: 0, nz: 0 }

interface CushionShape { cx: number; cz: number; a: number; b: number; seed: number; sag: [number, number, number][] }

function cushionHeight(c: CushionShape, x: number, z: number, d: number) {
  const kx = 1 - Math.pow(Math.min(1, Math.abs(x / c.a)), 2.6), kz = 1 - Math.pow(Math.min(1, Math.abs(z / c.b)), 2.6)
  let y = 0.034 * Math.pow(kx * kz, 0.62)
  for (const [sx, sz, depth] of c.sag) y -= depth * Math.exp(-(((x - sx) / 0.21) ** 2) - (((z - sz) / 0.165) ** 2))
  // stuffing that has moved, then the gathers along the seam
  y += fbm(x * 5 + c.seed, z * 5) * 0.0055
  const along = Math.abs(x) * c.b > Math.abs(z) * c.a ? z + 3 : x
  const near = Math.exp(-Math.max(0, d) / 0.045)
  y += noise2(along * 38 + c.seed * 3, c.seed) * 0.0034 * near + noise2(along * 90, c.seed + 2) * 0.0009 * near
  // tension runs from the front corners toward where people sit
  for (const sx of [-1, 1]) {
    const fx = x - sx * c.a * 0.93, fz = z - c.b * 0.93
    const along2 = (-sx * fx * 0.8 - fz * 0.6), across = (fx * sx * -0.6 + fz * 0.8)
    if (along2 > 0) y += Math.sin(across * 130 + noise2(along2 * 9, sx + c.seed) * 2.2) * 0.0016 * Math.exp(-((across / 0.05) ** 2)) * smooth(along2, 0, 0.05) * (1 - smooth(along2, 0.1, 0.26))
  }
  return y
}

function cushionAt(c: CushionShape) {
  return (s: number, t: number, out: THREE.Vector3) => {
    let x = s - c.a, z = c.b - t // cloth t runs from the front edge to the back
    inset(x, z, c.a, c.b, io)
    if (io.d < 0) { x += io.nx * io.d; z += io.nz * io.d; io.d = 0 }
    const { d, nx, nz } = io
    let y = cushionHeight(c, x, z, d)
    if (d < EDGE) {
      const k = (EDGE - d) / ROLL
      const back = EDGE - d - ROLL * Math.sin(k)
      x -= nx * back; z -= nz * back
      y -= ROLL * (1 - Math.cos(k))
    }
    return out.set(c.cx + x, SEAT + y, c.cz + z)
  }
}

// ---------- back ----------

const LEAN = 0.235
const BW = 0.186
const BH = 0.142
const B0 = 0.115
const ROWS = 3
const BR = 0.056
const BACK_H = 0.47
const UP = [Math.cos(LEAN), -Math.sin(LEAN)] // y, z along the back
const OUT = [Math.sin(LEAN), Math.cos(LEAN)] // y, z out of the back

function camel(x: number) { return 1 + 0.085 * Math.cos(clamp((x - 0.1) / 0.95, -1, 1) * Math.PI) }
const saw = (p: number) => { const s = Math.sin(Math.PI * p); return s * s }

/** 0 at the bottom of a fold .. 1 on top of a tuft. */
function tuft(x: number, t: number) {
  const tc = clamp(t, B0, B0 + BH * (ROWS - 1))
  const wob = noise2(x * 6, t * 6 + 9) * 0.035
  const p = (x - 0.1) / BW - (tc - B0) / (2 * BH) + wob
  const q = (x - 0.1) / BW + (tc - B0) / (2 * BH) - wob * 0.6
  return Math.pow(saw(p) + 0.006, 0.27) * Math.pow(saw(q) + 0.006, 0.27)
}
function puff(x: number, t: number) {
  const deep = tuft(x, t)
  const over = smooth(t, B0 + BH * (ROWS - 1), B0 + BH * (ROWS - 1) + 0.13)
  const under = smooth(B0 - t, 0, B0)
  let y = 0.036 * (deep * (1 - over * 0.75) + over * 0.62) * (1 - under * 0.6)
  // buttons bite deeper than the folds that join them
  const row = Math.round((clamp(t, B0, B0 + BH * (ROWS - 1)) - B0) / BH)
  const bx = (Math.round((x - 0.1) / BW - row * 0.5) + row * 0.5) * BW + 0.1
  const bt = B0 + row * BH
  const r2 = ((x - bx) ** 2 + (t - bt) ** 2) / 0.021 ** 2
  y -= 0.012 * Math.exp(-r2)
  return y + fbm(x * 7, t * 7 + 40) * 0.003
}

export const buttons: [number, number][] = []
for (let r = 0; r < ROWS; r++) for (let i = -8; i <= 8; i++) {
  const x = (i + r * 0.5) * BW + 0.1
  if (x > LEFT + 0.03 && x < RIGHT - 0.03) buttons.push([x, B0 + r * BH])
}

function backAt(s: number, t: number, out: THREE.Vector3) {
  const x = LEFT - 0.02 + s
  const high = BACK_H * camel(x)
  const y0 = 0.4, z0 = BACK_Z - 0.012
  if (t < BACK_H) {
    const k = t / BACK_H
    // it swells again where it tucks in behind the seat, so you never see down the crack
    const o = puff(x, t) + 0.02 * Math.sin(Math.PI * k) + 0.02 * smooth(0.095 - t, 0, 0.06)
    const l = k * high
    return out.set(x, y0 + UP[0] * l + OUT[0] * o, z0 + UP[1] * l + OUT[1] * o)
  }
  const a = (t - BACK_H) / BR
  const o = BR + puff(x, t) * (1 - smooth(a, 0.2, 2.2))
  const cy = y0 + UP[0] * high - OUT[0] * BR, cz = z0 + UP[1] * high - OUT[1] * BR
  const c = Math.cos(a), sn = Math.sin(a)
  return out.set(x, cy + (OUT[0] * c + UP[0] * sn) * o, cz + (OUT[1] * c + UP[1] * sn) * o)
}

// ---------- arms ----------

const AR = 0.083
const AL = 0.185
export const ARM_DEPTH = 0.71
const ARM_SPAN = AL + AR * 4.3

function armAt(side: -1 | 1) {
  const x0 = side < 0 ? LEFT : RIGHT
  return (s: number, t: number, out: THREE.Vector3) => {
    const z = 0.375 - s
    const fat = 1 + 0.13 * smooth(z, 0.05, 0.37) - 0.05 * smooth(-z, 0.1, 0.33)
    const worn = fbm(s * 6 + side * 5, t * 6) * 0.0045 + noise2(s * 34, t * 5 + side) * 0.0013 * smooth(z, 0.25, 0.37)
    let x: number, y: number
    if (t < AL) {
      const k = t / AL
      x = 0.012 * Math.sin(Math.PI * k) + worn
      y = 0.41 + t
      return out.set(x0 - side * x, y, z)
    }
    const a = (t - AL) / AR
    const r = AR * fat + worn
    x = Math.cos(a) * r - AR * fat
    y = 0.41 + AL + Math.sin(a) * r - 0.008 * Math.exp(-(((z - 0.12) / 0.12) ** 2)) * Math.max(0, Math.sin(a))
    return out.set(x0 - side * x, y, z)
  }
}

// ---------- building ----------

function sheet(name: string, u: number, v: number, w: number, h: number, nap: [number, number], cell: number, at: Sheet['at'], flip: boolean, open: (s: number, t: number) => number = () => 1): Sheet {
  const e = 0.0012
  const a = new THREE.Vector3(), b = new THREE.Vector3()
  const frame = (s: number, t: number, out: Frame = { p: new THREE.Vector3(), n: new THREE.Vector3(), s: new THREE.Vector3(), t: new THREE.Vector3() }) => {
    s = clamp(s, 0, w); t = clamp(t, 0, h)
    const s0 = Math.max(0, s - e), s1 = Math.min(w, s + e), t0 = Math.max(0, t - e), t1 = Math.min(h, t + e)
    out.s.copy(at(s1, t, a)).sub(at(s0, t, b))
    if (out.s.lengthSq() < 1e-12) out.s.set(1, 0, 0)
    out.t.copy(at(s, t1, a)).sub(at(s, t0, b))
    if (out.t.lengthSq() < 1e-12) out.t.set(0, 0, -1)
    out.s.normalize(); out.t.normalize()
    out.n.crossVectors(out.s, out.t).normalize()
    if (flip) out.n.negate()
    at(s, t, out.p)
    return out
  }
  const build = (size: number, full: boolean) => {
    const nx = Math.round(w / size), ny = Math.round(h / size), count = (nx + 1) * (ny + 1)
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2)
    const tan = full ? new Float32Array(count * 3) : null, bit = full ? new Float32Array(count * 3) : null
    const f = frame(0, 0), how = full ? new Float32Array(count * 2).fill(1) : null
    let k = 0
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, k++) {
      const s = (i / nx) * w, t = (j / ny) * h
      if (full) { frame(s, t, f); f.n.toArray(nor, k * 3); f.s.toArray(tan!, k * 3); f.t.toArray(bit!, k * 3); how![k * 2 + 1] = open(s, t) } else at(s, t, f.p)
      f.p.toArray(pos, k * 3)
      uv[k * 2] = (u + s) / ATLAS; uv[k * 2 + 1] = (v + t) / ATLAS
    }
    const index = new Uint32Array(nx * ny * 6)
    k = 0
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const p = j * (nx + 1) + i, q = p + 1, r = p + nx + 1, z = r + 1
      if (flip) index.set([p, r, q, q, r, z], k); else index.set([p, q, r, q, z, r], k)
      k += 6
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    if (full) {
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
      g.setAttribute('along', new THREE.BufferAttribute(tan!, 3))
      g.setAttribute('across', new THREE.BufferAttribute(bit!, 3))
      g.setAttribute('how', new THREE.BufferAttribute(how!, 2))
    }
    g.setIndex(new THREE.BufferAttribute(index, 1))
    return g
  }
  const mesh = new THREE.Mesh(build(cell, true))
  mesh.name = name
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  const pick = new THREE.Mesh(build(cell * 3, false), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  ;(pick.geometry as any).boundsTree = new MeshBVH(pick.geometry)
  pick.raycast = acceleratedRaycast
  pick.updateMatrixWorld()
  const me: Sheet = { name, u, v, w, h, nap, at, frame, mesh, pick }
  pick.userData.sheet = me
  return me
}

/** A round cord of cloth along a closed or open line of points. */
export function cord(points: THREE.Vector3[], radius: number, closed: boolean, sides = 10) {
  const n = points.length
  const pos: number[] = [], nor: number[] = [], tan: number[] = [], bit: number[] = [], uv: number[] = [], index: number[] = []
  const d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(), top = new THREE.Vector3(), o = new THREE.Vector3(), w = new THREE.Vector3()
  let run = 0
  const rings = closed ? n + 1 : n
  for (let i = 0; i < rings; i++) {
    const p = points[i % n], a = points[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]
    d.copy(b).sub(a).normalize()
    side.crossVectors(d, Math.abs(d.y) > 0.9 ? w.set(0, 0, 1) : up).normalize()
    top.crossVectors(side, d).normalize()
    if (i) run += points[i % n].distanceTo(points[(i - 1) % n])
    const r = radius * (1 + noise2(run * 40, 5) * 0.09)
    for (let k = 0; k <= sides; k++) {
      const q = (k / sides) * Math.PI * 2
      o.copy(side).multiplyScalar(Math.cos(q)).addScaledVector(top, Math.sin(q))
      pos.push(p.x + o.x * r, p.y + o.y * r, p.z + o.z * r)
      nor.push(o.x, o.y, o.z)
      tan.push(d.x, d.y, d.z)
      w.copy(side).multiplyScalar(-Math.sin(q)).addScaledVector(top, Math.cos(q))
      bit.push(w.x, w.y, w.z)
      uv.push(run / ATLAS, (k / sides) * radius * 6.283 / ATLAS)
      if (i < rings - 1 && k < sides) { const z = i * (sides + 1) + k; index.push(z, z + 1, z + sides + 1, z + 1, z + sides + 2, z + sides + 1) }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('along', new THREE.Float32BufferAttribute(tan, 3))
  g.setAttribute('across', new THREE.Float32BufferAttribute(bit, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  return g
}

/** Gives ordinary geometry the two cloth directions the velvet shader needs. */
export function clothe(g: THREE.BufferGeometry, down = new THREE.Vector3(0, -1, 0)) {
  const n = g.attributes.normal, p = g.attributes.position, count = n.count
  const tan = new Float32Array(count * 3), bit = new Float32Array(count * 3), uv = new Float32Array(count * 2)
  const N = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    N.fromBufferAttribute(n, i)
    b.copy(down).addScaledVector(N, -down.dot(N))
    if (b.lengthSq() < 1e-4) b.set(1, 0, 0).addScaledVector(N, -N.x)
    b.normalize(); a.crossVectors(b, N).normalize()
    a.toArray(tan, i * 3); b.toArray(bit, i * 3)
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i)
    uv[i * 2] = (px * a.x + py * a.y + pz * a.z) / ATLAS; uv[i * 2 + 1] = (px * b.x + py * b.y + pz * b.z) / ATLAS
  }
  g.setAttribute('along', new THREE.BufferAttribute(tan, 3))
  g.setAttribute('across', new THREE.BufferAttribute(bit, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

export function sofa() {
  const grow = ROLL * (TURN - Math.sin(TURN))
  const a = (RIGHT - LEFT) / 4 - 0.004 + grow, b = DEPTH / 2 + grow
  const cz = BACK_Z + 0.005 + DEPTH / 2
  const far: CushionShape = { cx: LEFT + (RIGHT - LEFT) / 4, cz, a, b, seed: 3, sag: [[-0.02, 0.03, 0.017], [0.2, 0.14, 0.008]] }
  const near: CushionShape = { cx: RIGHT - (RIGHT - LEFT) / 4, cz, a, b, seed: 11, sag: [[0.03, 0.0, 0.034]] }
  const gap = 0.02
  const armU = ARM_DEPTH
  // where a cushion is pressed against its neighbour the pile is shut
  const shut = (d: number, w = 0.045) => 0.12 + 0.88 * smooth(d, 0.012, 0.012 + w)
  // Default lie: away from the window and into the sofa, the way a hand smooths it down.
  const lie: [number, number] = [-0.52, 0.85]
  const sheets = [
    sheet('far cushion', gap, gap, a * 2, b * 2, lie, 0.0052, cushionAt(far), false, (s, t) => shut(s) * shut(b * 2 - t) * shut(a * 2 - s, 0.02)),
    sheet('near cushion', gap * 2 + a * 2, gap, a * 2, b * 2, lie, 0.0052, cushionAt(near), false, (s, t) => shut(a * 2 - s) * shut(b * 2 - t) * shut(s, 0.02)),
    sheet('back', gap, gap * 2 + b * 2, RIGHT - LEFT + 0.04, BACK_H + BR * 2.9, [-0.25, -0.95], 0.0042, backAt, false, (s, t) => 0.1 + 0.9 * smooth(tuft(LEFT - 0.02 + s, Math.min(t, B0 + BH * (ROWS - 1))) + smooth(t, B0 + BH * (ROWS - 1), BACK_H), 0.16, 0.62)),
    sheet('far arm', gap, gap * 3 + b * 2 + BACK_H + BR * 2.9, armU, ARM_SPAN, [0.75, -0.6], 0.0052, armAt(-1), false),
    sheet('near arm', gap * 2 + armU, gap * 3 + b * 2 + BACK_H + BR * 2.9, armU, ARM_SPAN, [0.75, -0.6], 0.0052, armAt(1), true),
  ]

  const group = new THREE.Group()
  for (const s of sheets) group.add(s.mesh)

  // --- the parts nobody strokes, but that hold it together
  const plain: THREE.BufferGeometry[] = []
  let caps = 0
  const v = new THREE.Vector3()
  for (const c of [far, near]) {
    const seam: THREE.Vector3[] = [], low: THREE.Vector3[] = []
    const at = cushionAt(c)
    const step = (n: number, f: (k: number) => [number, number]) => { for (let i = 0; i < n; i++) { const [x, z] = f(i / n); at(x + c.a, c.b - z, v); seam.push(v.clone()) } }
    const A = c.a - CORNER, B = c.b - CORNER
    // corners are walked by hand: each quarter turn starts where the straight ended
    const quarter = (cx: number, cz: number, from: number, dir: number) => step(8, (k) => [cx + Math.cos(from + dir * k * Math.PI / 2) * CORNER, cz + Math.sin(from + dir * k * Math.PI / 2) * CORNER])
    step(70, (k) => [A - 2 * A * k, -c.b]); quarter(-A, -B, -Math.PI / 2, -1); step(50, (k) => [-c.a, -B + 2 * B * k])
    quarter(-A, B, Math.PI, -1); step(70, (k) => [-A + 2 * A * k, c.b])
    quarter(A, B, Math.PI / 2, -1); step(50, (k) => [c.a, B - 2 * B * k])
    quarter(A, -B, 0, -1)
    for (const p of seam) low.push(new THREE.Vector3(c.cx + (p.x - c.cx) * 0.992, SEAT - 0.142, c.cz + (p.z - c.cz) * 0.992))
    // the cord stands proud of the edge, so that you see it from above
    const proud = seam.map((p) => { const x = p.x - c.cx, z = p.z - c.cz, k = 1 + 0.0045 / Math.hypot(x, z); return new THREE.Vector3(c.cx + x * k, p.y + 0.0035, c.cz + z * k) })
    plain.push(cord(proud, 0.0062, true), cord(low, 0.0056, true))
    // boxing
    const g = new THREE.BufferGeometry(), pos: number[] = [], idx: number[] = [], rows = 7
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seam.length; i++) {
      const p = seam[i % seam.length], q = low[i % seam.length], k = j / rows, bulge = Math.sin(k * Math.PI) * 0.007
      const dx = p.x - c.cx, dz = p.z - c.cz, l = Math.hypot(dx, dz)
      pos.push(p.x + (q.x - p.x) * k + (dx / l) * bulge, p.y + (q.y - p.y) * k, p.z + (q.z - p.z) * k + (dz / l) * bulge)
      if (j < rows && i < seam.length) { const z = j * (seam.length + 1) + i, y = z + seam.length + 1; idx.push(z, y, z + 1, z + 1, y, y + 1) }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
    plain.push(clothe(g))
  }
  for (const side of [-1, 1] as const) {
    const at = armAt(side), rim: THREE.Vector3[] = []
    for (let i = 0; i <= 60; i++) rim.push(at(0, (i / 60) * ARM_SPAN, v).clone())
    const x1 = (side < 0 ? LEFT : RIGHT) + side * 0.15
    rim.push(new THREE.Vector3(x1, 0.3, 0.375), new THREE.Vector3(x1, 0.12, 0.375))
    plain.push(cord(rim.map((p) => p.clone().setZ(p.z + 0.001)), 0.0058, false))
    const x0 = side < 0 ? LEFT : RIGHT
    const shape = new THREE.Shape([new THREE.Vector2(x0, 0.12), ...rim.map((p) => new THREE.Vector2(p.x, p.y))])
    const face = new THREE.ShapeGeometry(shape); face.translate(0, 0, 0.375)
    const f = face.toNonIndexed(); f.computeVertexNormals()
    const n = f.attributes.normal as THREE.BufferAttribute
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0, 1)
    plain.push(clothe(f))
    const outer = new THREE.BoxGeometry(0.1, 0.44, 0.7); outer.translate(x0 + side * 0.1, 0.34, 0.02); plain.push(clothe(outer))
  }
  const deck = new THREE.BoxGeometry(RIGHT - LEFT, 0.2, 0.66, 1, 1, 1); deck.translate((LEFT + RIGHT) / 2, 0.215, 0.02)
  const behind = new THREE.BoxGeometry(RIGHT - LEFT + 0.2, 0.72, 0.06); behind.translate((LEFT + RIGHT) / 2, 0.47, -0.46)
  plain.push(clothe(deck), clothe(behind))

  // covered buttons, one of them lost years ago, in the cloth of the sofa
  const spots = buttons.filter((_, i) => i !== 13), back = sheets[2]
  for (const [x, t] of spots) {
    const f = back.frame(x - (LEFT - 0.02), t), cap = new THREE.SphereGeometry(0.0128, 20, 10); cap.scale(1, 1, 0.4)
    const n = new THREE.Vector3(0, OUT[0], OUT[1]), up = new THREE.Vector3(0, UP[0], UP[1])
    cap.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), up, n).setPosition(f.p.x + n.x * 0.0015, f.p.y + n.y * 0.0015, f.p.z + n.z * 0.0015))
    plain.push(clothe(cap)); caps += cap.attributes.position.count
  }
  const lost = buttons[13]

  const trim = new THREE.Mesh(merge(plain))
  // over a button the cloth is stretched tight, and shows half of its shine
  const count = trim.geometry.attributes.position.count
  trim.geometry.setAttribute('how', new THREE.BufferAttribute(Float32Array.from({ length: count * 2 }, (_, i) => (i % 2) * (i >> 1 < count - caps ? 1 : 0.4)), 2))
  trim.name = 'trim'
  trim.castShadow = trim.receiveShadow = true
  group.add(trim)

  const picks = sheets.map((s) => s.pick)
  const hits: THREE.Intersection[] = []
  return {
    group, sheets, trim, lost: back.frame(lost[0] - (LEFT - 0.02), lost[1]),
    pick(ray: THREE.Raycaster, out: Hit): Hit | null {
      hits.length = 0
      ray.intersectObjects(picks, false, hits)
      const h = hits[0]
      if (!h?.uv) return null
      const s = h.object.userData.sheet as Sheet
      out.sheet = s; out.s = h.uv.x * ATLAS - s.u; out.t = h.uv.y * ATLAS - s.v
      out.point.copy(h.point); out.distance = h.distance
      return out
    },
  }
}

/** Joins cloth geometries that all carry position, normal, along, across and uv. */
export function merge(list: THREE.BufferGeometry[]) {
  const names = ['position', 'normal', 'along', 'across', 'uv'] as const
  let verts = 0, tris = 0
  for (const g of list) { verts += g.attributes.position.count; tris += g.index ? g.index.count : g.attributes.position.count }
  const out = new THREE.BufferGeometry()
  const index = new Uint32Array(tris)
  let at = 0, ix = 0
  const arrays = Object.fromEntries(names.map((n) => [n, new Float32Array(verts * (n === 'uv' ? 2 : 3))]))
  for (const g of list) {
    const count = g.attributes.position.count
    for (const n of names) arrays[n].set(g.attributes[n].array as Float32Array, at * (n === 'uv' ? 2 : 3))
    if (g.index) for (let i = 0; i < g.index.count; i++) index[ix++] = g.index.getX(i) + at
    else for (let i = 0; i < count; i++) index[ix++] = i + at
    at += count
  }
  for (const n of names) out.setAttribute(n, new THREE.BufferAttribute(arrays[n], n === 'uv' ? 2 : 3))
  out.setIndex(new THREE.BufferAttribute(index, 1))
  return out
}
