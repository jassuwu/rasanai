// The dried film: an XPBD sheet that is glued to the skin one vertex at a time.
//
// Two scales are solved together. The sheet itself (stretch, bend, drape, contact) is small-step XPBD. The pull is
// solved separately as taut lines from the pinch to every bond on the peel front, along the shortest way through
// the film. That gives real tensions in newtons without waiting for a sheet of thousands of vertices to converge,
// and the same numbers drive the bonds, the tearing, the skin, the weight in the hand and the sound.
import type { Sheet } from './sheet'

export interface Skin {
  /** Current world position and normal of the skin under each vertex. */
  p: Float32Array
  n: Float32Array
}

export interface Break { v: number; energy: number }

export const NOMINAL = 0.00025
const GRAVITY = 9.81
/** Energy to peel a metre of width by a metre, N/m. Everything else is quoted against it. */
export const GAMMA = 26
const HAND_MASS = 0.05

export interface FilmTuning { tau: number; power: number; quiet: number; tear: number; run: number; kick: number; heal: number; slip: number; settle: number; give: number; hand: number; gain: number; damp: number; least: number }
/** `give` is how far skin follows before an average bond lets go, `hand` the stiffness of the arm. `kick` is how much a bond giving way loads its neighbours: it turns a smooth creep into sticking and slipping. */
export const TUNE: FilmTuning = { tau: 0.12, power: 2, quiet: 0.8, tear: 4.7, run: 0.62, kick: 0.9, heal: 2.5, slip: 0.95, settle: 0.034, give: 0.0011, hand: 130, gain: 0.04, damp: 0.32, least: 0.075 }

/** `gap` is how far above the surface it should come to rest. */
export type Contact = (x: number, y: number, z: number, gap: number, out: Float32Array) => boolean

export function makeFilm(s: Sheet, strength: Float32Array) {
  const cap = Math.ceil(s.n * 1.5) + 200
  const capE = Math.ceil(s.tri.length * 0.5 * 1.4) + 600
  let n = s.n
  const F = s.tri.length / 3
  const tri = Uint16Array.from(s.tri)

  const x = new Float32Array(cap * 3), prev = new Float32Array(cap * 3), vel = new Float32Array(cap * 3), nor = new Float32Array(cap * 3)
  const uv = new Float32Array(cap * 2), thick = new Float32Array(cap), area = new Float32Array(cap), gamma = new Float32Array(cap)
  const w = new Float32Array(cap), bonded = new Uint8Array(cap), damage = new Float32Array(cap), rim = new Uint8Array(cap)
  /** Which original vertex each one was split from: the skin under it, its place in the print. */
  const root = new Uint16Array(cap)
  const geo = new Float32Array(cap).fill(Infinity), piece = new Int16Array(cap)
  /** Seconds since it left the skin, -1 while it is on. */
  const free = new Float32Array(cap).fill(-1)
  const load = new Float32Array(cap)
  uv.set(s.uv); thick.set(s.thick); gamma.set(strength)
  for (let i = 0; i < n; i++) root[i] = i

  // --- faces around each vertex
  const SLOTS = 10
  const vf = new Int16Array(cap * SLOTS), vfn = new Uint8Array(cap)
  for (let f = 0; f < F; f++) for (let k = 0; k < 3; k++) { const v = tri[f * 3 + k]; if (vfn[v] < SLOTS) vf[v * SLOTS + vfn[v]++] = f }

  // --- edges, each knowing its two faces and the corner opposite in each
  let E = 0
  const e0 = new Uint16Array(capE), e1 = new Uint16Array(capE), o0 = new Uint16Array(capE), o1 = new Uint16Array(capE)
  const f0 = new Int16Array(capE), f1 = new Int16Array(capE)
  const len = new Float32Array(capE), kb = new Float32Array(capE * 4), kw = new Float32Array(capE), rest = new Float32Array(capE), rest0 = new Float32Array(capE)
  const fe = new Int32Array(F * 3).fill(-1)

  let pieces: { id: number; count: number; bonds: number; area: number; asleep: boolean; still: number }[] = []
  let order = new Uint16Array(0)
  let active = new Uint16Array(capE)
  let nActive = 0
  let nBend = 0
  let front = new Uint16Array(cap)
  let nFront = 0
  const frontDir = new Float32Array(cap * 3)
  let dirty = true
  let topo = 0

  const breaks: Break[] = []
  const NECK = 160, BIN = 0.0017, PAD = 3
  const neck = new Float32Array(NECK)

  const grip = {
    v: -1, on: false,
    p: new Float32Array(3), vel: new Float32Array(3), target: new Float32Array(3),
    /** Newtons on the fingers. */
    force: 0, dir: new Float32Array(3), pull: new Float32Array(3),
    /** 1 is about to rip. */
    strain: 0,
  }
  const crack = { tip: -1, from: -1, dx: 0, dy: 0, wait: 0, steps: 0, on: false }
  let tore = 0
  /** The whole front moves easier while it is moving. This is where the ticking comes from. */
  let slip = 0
  const out = new Float32Array(6)
  let contact: Contact | null = null
  let wind: ((i: number, t: number) => number) | null = null
  let time = 0
  let seed = 7
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }

  function d3(a: Float32Array, i: number, j: number) {
    return Math.hypot(a[i * 3] - a[j * 3], a[i * 3 + 1] - a[j * 3 + 1], a[i * 3 + 2] - a[j * 3 + 2])
  }

  /** Lay the sheet on the skin and take that as the shape it dried in. */
  function lay(skin: Skin, lifted: (i: number) => number) {
    for (let i = 0; i < n * 3; i++) { x[i] = prev[i] = skin.p[i]; nor[i] = skin.n[i]; vel[i] = 0 }
    buildEdges()
    for (let i = 0; i < n; i++) {
      const up = lifted(i)
      bonded[i] = up > 0 ? 0 : 1
      free[i] = up > 0 ? 9 : -1
      w[i] = up > 0 ? 1 : 0
      for (let k = 0; k < 3; k++) x[i * 3 + k] = prev[i * 3 + k] = x[i * 3 + k] + nor[i * 3 + k] * up
    }
    label()
    dirty = true
  }

  function buildEdges() {
    const key = new Map<number, number>()
    E = 0
    area.fill(0)
    for (let f = 0; f < F; f++) {
      for (let k = 0; k < 3; k++) {
        const a = tri[f * 3 + k], b = tri[f * 3 + ((k + 1) % 3)], c = tri[f * 3 + ((k + 2) % 3)]
        const id = a < b ? a * 65536 + b : b * 65536 + a
        const have = key.get(id)
        if (have === undefined) {
          e0[E] = a; e1[E] = b; o0[E] = c; o1[E] = 0; f0[E] = f; f1[E] = -1
          len[E] = d3(x, a, b); key.set(id, E); fe[f * 3 + k] = E; E++
        } else { o1[have] = c; f1[have] = f; fe[f * 3 + k] = have }
      }
      const a = tri[f * 3], b = tri[f * 3 + 1], c = tri[f * 3 + 2]
      const A = heron(d3(x, a, b), d3(x, b, c), d3(x, c, a)) / 3
      area[a] += A; area[b] += A; area[c] += A
    }
    for (let e = 0; e < E; e++) {
      if (f1[e] < 0) { rim[e0[e]] = 1; rim[e1[e]] = 1; continue }
      // Weights that vanish on any flat layout of these four corners, so an uneven mesh has no grain to it.
      const a = e0[e], b = e1[e], c = o0[e], d = o1[e], L = len[e]
      const ac = d3(x, a, c), bc = d3(x, b, c), ad = d3(x, a, d), bd = d3(x, b, d)
      const A0 = 4 * heron(L, bc, ac), A1 = 4 * heron(L, bd, ad)
      const c1 = (L * L + ac * ac - bc * bc) / A0, c2 = (L * L + ad * ad - bd * bd) / A1
      const c3 = (L * L + bc * bc - ac * ac) / A0, c4 = (L * L + bd * bd - ad * ad) / A1
      const sum = c1 + c2 + c3 + c4
      const k = [(c3 + c4) / sum, (c1 + c2) / sum, -(c1 + c3) / sum, -(c2 + c4) / sum]
      kb.set(k, e * 4)
      kw[e] = k[0] * k[0] + k[1] * k[1] + k[2] * k[2] + k[3] * k[3]
      let sag = 0
      for (let i = 0; i < 3; i++) sag += (k[0] * x[a * 3 + i] + k[1] * x[b * 3 + i] + k[2] * x[c * 3 + i] + k[3] * x[d * 3 + i]) * (nor[a * 3 + i] + nor[b * 3 + i]) * 0.5
      // It remembers the hand, a little flattened, and drying shrank the outer face: thin parts want to curl up.
      const t = (thick[a] + thick[b]) * 0.5
      const thin = Math.max(0, 1 - t / (NOMINAL * 0.95))
      rest[e] = rest0[e] = sag * 0.75 - (0.00003 + 0.00026 * thin * thin)
    }
  }

  // ---------- topology ----------

  function label() {
    piece.fill(-1)
    pieces = []
    const stack = new Uint16Array(cap)
    for (let i = 0; i < n; i++) {
      if (piece[i] >= 0) continue
      const id = pieces.length
      const info = { id, count: 0, bonds: 0, area: 0, asleep: false, still: 0 }
      let top = 0
      stack[top++] = i; piece[i] = id
      while (top) {
        const v = stack[--top]
        info.count++; info.area += area[v]; if (bonded[v]) info.bonds++
        for (let k = 0; k < vfn[v]; k++) {
          const f = vf[v * SLOTS + k]
          for (let c = 0; c < 3; c++) { const u = tri[f * 3 + c]; if (piece[u] < 0) { piece[u] = id; stack[top++] = u } }
        }
      }
      pieces.push(info)
    }
  }

  /** Give every separate fan of faces around v its own vertex. */
  function fan(v: number) {
    const count = vfn[v]
    if (count < 2) return
    const group = new Int8Array(count).fill(-1)
    let groups = 0
    for (let k = 0; k < count; k++) {
      if (group[k] >= 0) continue
      const todo = [k]
      group[k] = groups
      while (todo.length) {
        const f = vf[v * SLOTS + todo.pop()!]
        for (let c = 0; c < 3; c++) {
          const e = fe[f * 3 + c]
          if (e0[e] !== v && e1[e] !== v) continue
          const g = f0[e] === f ? f1[e] : f0[e]
          if (g < 0) continue
          for (let m = 0; m < count; m++) if (vf[v * SLOTS + m] === g && group[m] < 0) { group[m] = groups; todo.push(m) }
        }
      }
      groups++
    }
    const faces = Array.from({ length: count }, (_, k) => vf[v * SLOTS + k])
    for (let g = 1; g < groups; g++) {
      if (n >= cap) return
      const u = n++
      for (let k = 0; k < 3; k++) { x[u * 3 + k] = x[v * 3 + k]; prev[u * 3 + k] = prev[v * 3 + k]; vel[u * 3 + k] = vel[v * 3 + k]; nor[u * 3 + k] = nor[v * 3 + k] }
      uv[u * 2] = uv[v * 2]; uv[u * 2 + 1] = uv[v * 2 + 1]
      thick[u] = thick[v]; area[u] = area[v] * 0.5; gamma[u] = gamma[v]; w[u] = v === grip.v ? 1 : w[v]
      bonded[u] = bonded[v]; damage[u] = damage[v]; root[u] = root[v]; free[u] = free[v]; geo[u] = geo[v]; rim[u] = 1; vfn[u] = 0
      for (let k = 0; k < count; k++) {
        if (group[k] !== g) continue
        const f = faces[k]
        for (let c = 0; c < 3; c++) {
          if (tri[f * 3 + c] === v) tri[f * 3 + c] = u
          const e = fe[f * 3 + c]
          if (e0[e] === v) e0[e] = u
          if (e1[e] === v) e1[e] = u
          if (f0[e] === f && o0[e] === v) o0[e] = u
          if (f1[e] === f && o1[e] === v) o1[e] = u
        }
        vf[u * SLOTS + vfn[u]++] = f
      }
    }
    let kept = 0
    for (let k = 0; k < count; k++) if (group[k] === 0) vf[v * SLOTS + kept++] = faces[k]
    vfn[v] = kept
    if (groups > 1) { area[v] *= 0.5; rim[v] = 1 }
  }

  function cut(e: number) {
    if (f1[e] < 0 || E >= capE) return
    const f = f1[e], d = E++
    e0[d] = e0[e]; e1[d] = e1[e]; o0[d] = o1[e]; o1[d] = 0; f0[d] = f; f1[d] = -1; len[d] = len[e]; f1[e] = -1
    for (let c = 0; c < 3; c++) if (fe[f * 3 + c] === e) fe[f * 3 + c] = d
    const a = e0[e], b = e1[e]
    rim[a] = 1; rim[b] = 1
    fan(a); fan(b)
    topo++
    dirty = true
  }

  // ---------- distances through the film from the pinch ----------

  const heap = new Uint16Array(cap * 4)
  const heapD = new Float32Array(cap * 4)
  const done = new Uint8Array(cap)
  function spread(from: number) {
    geo.fill(Infinity); done.fill(0)
    let size = 0
    const push = (v: number, d: number) => {
      if (size >= heap.length) return
      let i = size++
      while (i > 0) { const p = (i - 1) >> 1; if (heapD[p] <= d) break; heap[i] = heap[p]; heapD[i] = heapD[p]; i = p }
      heap[i] = v; heapD[i] = d
    }
    const pop = () => {
      const v = heap[0]
      const lv = heap[--size], ld = heapD[size]
      let i = 0
      for (;;) { let c = i * 2 + 1; if (c >= size) break; if (c + 1 < size && heapD[c + 1] < heapD[c]) c++; if (heapD[c] >= ld) break; heap[i] = heap[c]; heapD[i] = heapD[c]; i = c }
      heap[i] = lv; heapD[i] = ld
      return v
    }
    geo[from] = 0; push(from, 0)
    while (size) {
      const v = pop()
      if (done[v]) continue
      done[v] = 1
      for (let k = 0; k < vfn[v]; k++) {
        const f = vf[v * SLOTS + k]
        for (let c = 0; c < 3; c++) {
          const e = fe[f * 3 + c]
          const a = e0[e], b = e1[e]
          if (a === v || b === v) {
            const u = a === v ? b : a, d = geo[v] + len[e]
            if (d < geo[u]) { geo[u] = d; push(u, d) }
          }
        }
        // Across the face, so that distance is round and not hexagonal.
        for (let c = 0; c < 3; c++) {
          const p = tri[f * 3 + c]
          if (p === v || !done[p]) continue
          let q = -1
          for (let m = 0; m < 3; m++) { const t = tri[f * 3 + m]; if (t !== v && t !== p) q = t }
          if (q < 0 || done[q]) continue
          let vp = 0, vq = 0, pq = 0
          for (let m = 0; m < 3; m++) { const e = fe[f * 3 + m], a = e0[e], b = e1[e]; if (a !== q && b !== q) vp = len[e]; else if (a !== p && b !== p) vq = len[e]; else pq = len[e] }
          const d = across(geo[v], geo[p], vp, vq, pq)
          if (d < geo[q]) { geo[q] = d; push(q, d) }
        }
      }
    }
  }

  // ---------- lists ----------

  function lists() {
    dirty = false
    // From the fingers outward: one sweep then carries the pull along the whole flap.
    if (order.length !== E || grip.on) {
      order = new Uint16Array(E)
      const bins = new Int32Array(600)
      const bin = (e: number) => { const g = Math.min(geo[e0[e]], geo[e1[e]]); return g === Infinity ? 599 : Math.min(598, (g / 0.0005) | 0) }
      for (let e = 0; e < E; e++) bins[bin(e)]++
      let sum = 0
      for (let i = 0; i < 600; i++) { const c = bins[i]; bins[i] = sum; sum += c }
      for (let e = 0; e < E; e++) order[bins[bin(e)]++] = e
    }
    nActive = 0
    for (let i = 0; i < E; i++) {
      const e = order[i]
      if (w[e0[e]] + w[e1[e]] === 0) continue
      const p = pieces[piece[e0[e]]]
      if (p?.asleep) continue
      active[nActive++] = e
    }
    nBend = nActive
    nFront = 0
    for (let v = 0; v < n; v++) {
      if (!bonded[v]) continue
      let mx = 0, my = 0, mz = 0, k = 0
      for (let c = 0; c < vfn[v]; c++) {
        const f = vf[v * SLOTS + c]
        for (let m = 0; m < 3; m++) {
          const u = tri[f * 3 + m]
          if (u === v || bonded[u]) continue
          // Where that neighbour used to lie, not where it is now.
          mx += home[root[u] * 3] - home[root[v] * 3]; my += home[root[u] * 3 + 1] - home[root[v] * 3 + 1]; mz += home[root[u] * 3 + 2] - home[root[v] * 3 + 2]; k++
        }
      }
      if (!k) continue
      const l = Math.hypot(mx, my, mz) || 1
      frontDir[nFront * 3] = mx / l; frontDir[nFront * 3 + 1] = my / l; frontDir[nFront * 3 + 2] = mz / l
      front[nFront++] = v
    }
    if (grip.on) {
      neck.fill(0)
      let near = Infinity
      for (let i = 0; i < nFront; i++) near = Math.min(near, geo[front[i]])
      for (let v = 0; v < n; v++) if (!bonded[v] && geo[v] < Infinity) { const b = (geo[v] / BIN) | 0; if (b < NECK) neck[b] += (area[v] / BIN) * (thick[v] / NOMINAL) }
      neckEnd = Math.min(NECK - 1, Math.max(3, (near / BIN) | 0))
    }
  }
  let neckEnd = 3
  let home: Float32Array = s.home
  let posed = false
  let substeps = 9
  const goal = [0, 0, 0], toward = [0, 0, 0]

  // ---------- one frame ----------

  function step(dt: number, skin: Skin) {
    time += dt
    breaks.length = 0
    tore = 0
    if (posed) { grip.force = grip.strain = 0; grip.pull.fill(0); for (let k = 0; k < 3; k++) toward[k] = grip.p[k]; normals(); return }
    home = skin.p
    for (let v = 0; v < n; v++) {
      if (bonded[v]) {
        const r = root[v] * 3, i = v * 3
        x[i] = skin.p[r]; x[i + 1] = skin.p[r + 1]; x[i + 2] = skin.p[r + 2]
        nor[i] = skin.n[r]; nor[i + 1] = skin.n[r + 1]; nor[i + 2] = skin.n[r + 2]
      } else if (free[v] < 9) free[v] += dt
      load[v] = 0
    }
    if (dirty) lists()
    // Steps of one size at any frame rate. Bonds, tears and the stiffness of the film were all tuned at this one.
    substeps = Math.max(3, Math.min(24, Math.round(dt * 540)))
    const h = dt / substeps
    for (let k = 0; k < 3; k++) goal[k] = grip.target[k]
    grip.force = 0; grip.pull[0] = grip.pull[1] = grip.pull[2] = 0
    let strain = 0
    for (let k = 0; k < substeps; k++) {
      // The fingers get there over the whole frame, not all at once at the start of it.
      const u = 1 / (substeps - k)
      for (let c = 0; c < 3; c++) toward[c] += (goal[c] - toward[c]) * u
      strain = Math.max(strain, pull(h))
      move(h)
      if (dirty) lists()
      solve(h, k)
      after(h)
    }
    grip.force = Math.hypot(grip.pull[0], grip.pull[1], grip.pull[2])
    grip.strain += (strain - grip.strain) * Math.min(1, dt * 25)
    normals()
    set(dt)
    rest_(dt)
  }

  /** The hand on its spring, held back by every taut line. Loads the bonds, breaks them, and starts tears. */
  function pull(h: number) {
    if (!grip.on) return 0
    const g = grip.p, gv = grip.vel, gt = toward
    const q0 = g[0], q1 = g[1], q2 = g[2]
    const HAND_K = TUNE.hand, HAND_C = 2 * Math.sqrt(HAND_K * HAND_MASS) * TUNE.damp
    for (let k = 0; k < 3; k++) {
      gv[k] += ((gt[k] - g[k]) * HAND_K - gv[k] * HAND_C) / HAND_MASS * h
      g[k] += gv[k] * h
    }
    const wg = 1 / HAND_MASS, hh = h * h
    let fx = 0, fy = 0, fz = 0, peak = 0
    let broke = false
    slip *= Math.exp(-h / TUNE.settle)
    const hold = 1.2 - TUNE.slip * slip
    for (let i = 0; i < nFront; i++) {
      const v = front[i]
      const lim = geo[v]
      if (lim === Infinity || !bonded[v]) continue
      let dx = g[0] - home[root[v] * 3], dy = g[1] - home[root[v] * 3 + 1], dz = g[2] - home[root[v] * 3 + 2]
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
      const C = d - lim * 1.004
      if (C <= 0) { damage[v] = Math.max(0, damage[v] - h * TUNE.heal); continue }
      dx /= d; dy /= d; dz /= d
      const k = (GAMMA * BIN) / TUNE.give
      const lam = C / (wg + 1 / (k * hh))
      g[0] -= dx * lam * wg; g[1] -= dy * lam * wg; g[2] -= dz * lam * wg
      const T = lam / hh
      fx += dx * T; fy += dy * T; fz += dz * T
      // Energy the front would release here: nothing if you only drag it flat, most when you fold it back.
      const c = dx * frontDir[i * 3] + dy * frontDir[i * 3 + 1] + dz * frontDir[i * 3 + 2]
      const q = (T / BIN) * (1 - c) / (gamma[v] * hold)
      load[v] = Math.max(load[v], Math.min(1.6, q))
      if (q < TUNE.quiet) damage[v] = Math.max(0, damage[v] - h * TUNE.heal)
      // However hard it is pulled, a bond needs a moment. Outrun that and the film takes the load, and rips.
      else damage[v] += h * Math.min(1 / TUNE.least, Math.pow((q - TUNE.quiet) / (1 - TUNE.quiet), TUNE.power) / TUNE.tau)
      if (damage[v] >= 1) {
        letGo(v)
        breaks.push({ v, energy: Math.min(3, q) * gamma[v] / GAMMA })
        broke = true
        slip += (1 - slip) * TUNE.gain
        for (let c = 0; c < vfn[v]; c++) for (let m = 0; m < 3; m++) {
          const u = tri[vf[v * SLOTS + c] * 3 + m]
          // Each neighbour is met twice, once from either face.
          if (bonded[u] && damage[u] < 0.9) damage[u] = Math.min(0.9, damage[u] + TUNE.kick * 0.5 * rnd() * GAMMA / gamma[u])
        }
      }
    }
    for (let k = 0; k < 3; k++) gv[k] = (g[k] - (k === 0 ? q0 : k === 1 ? q1 : q2)) / h
    const f = Math.hypot(fx, fy, fz)
    grip.pull[0] += fx / substeps; grip.pull[1] += fy / substeps; grip.pull[2] += fz / substeps
    if (broke) dirty = true
    // The narrowest way between the fingers and the front carries it all.
    let worst = 0, at = PAD
    for (let b = PAD; b < neckEnd - 1; b++) { const s = f / Math.max(b * BIN < 0.016 ? 0.016 : 0.004, (neck[b - 1] + neck[b] + neck[b + 1]) / 3); if (s > worst) { worst = s; at = b } }
    peak = worst / (TUNE.tear * GAMMA)
    if (crack.on) {
      crack.wait -= h
      if (peak < TUNE.run) { crack.on = false } else while (crack.on && crack.wait <= 0) { advance(); crack.wait += (0.0035 + rnd() * 0.004) / Math.max(1, Math.min(8, peak * 1.4)) }
    } else if (peak > 1) startTear(at)
    return peak
  }

  function letGo(v: number) {
    bonded[v] = 0; damage[v] = 0; free[v] = 0; w[v] = v === grip.v ? 0 : 1
    const p = pieces[piece[v]]
    if (p) { p.bonds--; p.asleep = false }
  }

  /** The patch between finger and thumb does not rip. */
  const HELD = 0.0085

  function startTear(bin: number) {
    // From a notch in the rim, at the narrow place, where it is thinnest.
    let best = -1, score = Infinity
    for (let v = 0; v < n; v++) {
      if (!rim[v] || bonded[v] || geo[v] < HELD || geo[v] === Infinity) continue
      const b = Math.abs(geo[v] / BIN - bin)
      if (b > 2.5) continue
      const s = thick[v] / NOMINAL + b * 0.12 + rnd() * 0.5
      if (s < score) { score = s; best = v }
    }
    if (best < 0) return
    crack.on = true; crack.tip = best; crack.from = -1; crack.steps = 0; crack.wait = 0; crack.dx = crack.dy = 0
  }

  function advance() {
    const v = crack.tip
    // Straight across the pull, with the wander of something that is not perfectly even.
    let gx = 0, gy = 0
    for (let k = 0; k < vfn[v]; k++) for (let c = 0; c < 3; c++) {
      const u = tri[vf[v * SLOTS + k] * 3 + c]
      if (u === v || geo[u] === Infinity) continue
      const dx = uv[u * 2] - uv[v * 2], dy = uv[u * 2 + 1] - uv[v * 2 + 1], l = dx * dx + dy * dy
      gx += dx * (geo[u] - geo[v]) / l; gy += dy * (geo[u] - geo[v]) / l
    }
    const gl = Math.hypot(gx, gy) || 1
    let cx = -gy / gl, cy = gx / gl
    if (crack.steps === 0) {
      let ix = 0, iy = 0
      for (let k = 0; k < vfn[v]; k++) for (let c = 0; c < 3; c++) { const u = tri[vf[v * SLOTS + k] * 3 + c]; ix += uv[u * 2] - uv[v * 2]; iy += uv[u * 2 + 1] - uv[v * 2 + 1] }
      if (cx * ix + cy * iy < 0) { cx = -cx; cy = -cy }
    } else if (cx * crack.dx + cy * crack.dy < 0) { cx = -cx; cy = -cy }
    let best = -1, score = -0.15
    for (let k = 0; k < vfn[v]; k++) for (let c = 0; c < 3; c++) {
      const e = fe[vf[v * SLOTS + k] * 3 + c]
      if (f1[e] < 0 || (e0[e] !== v && e1[e] !== v)) continue
      const u = e0[e] === v ? e1[e] : e0[e]
      if (u === crack.from || geo[u] < HELD) continue
      const dx = uv[u * 2] - uv[v * 2], dy = uv[u * 2 + 1] - uv[v * 2 + 1], l = Math.hypot(dx, dy) || 1
      let s = (dx * cx + dy * cy) / l + (dx * crack.dx + dy * crack.dy) / l * 0.5 + rnd() * 0.45 - (thick[u] / NOMINAL) * 0.12
      if (bonded[u]) s -= 0.5
      if (s > score) { score = s; best = e }
    }
    if (best < 0) { crack.on = false; return }
    const u = e0[best] === v ? e1[best] : e0[best]
    const l = Math.hypot(uv[u * 2] - uv[v * 2], uv[u * 2 + 1] - uv[v * 2 + 1]) || 1
    crack.dx = (uv[u * 2] - uv[v * 2]) / l; crack.dy = (uv[u * 2 + 1] - uv[v * 2 + 1]) / l
    const wasRim = rim[u] && crack.steps > 0
    cut(best)
    crack.steps++; tore++
    crack.from = v; crack.tip = u
    label()
    spread(grip.v)
    lists()
    if (wasRim) crack.on = false
  }

  function move(h: number) {
    const calm = 1 - Math.exp(-1.6 * h), flat = 1 - Math.exp(-10 * h)
    for (let v = 0; v < n; v++) {
      const i = v * 3
      if (w[v] === 0) { if (v === grip.v && grip.on) { x[i] = grip.p[0]; x[i + 1] = grip.p[1]; x[i + 2] = grip.p[2] } prev[i] = x[i]; prev[i + 1] = x[i + 1]; prev[i + 2] = x[i + 2]; continue }
      if (pieces[piece[v]]?.asleep) continue
      let vx = vel[i], vy = vel[i + 1] - GRAVITY * h * 0.8, vz = vel[i + 2]
      const nx = nor[i], ny = nor[i + 1], nz = nor[i + 2]
      const air = wind ? wind(v, time) : 0
      const vn = (vx * nx + vy * ny + vz * nz - air) * flat
      vx -= nx * vn + vx * calm; vy -= ny * vn + vy * calm; vz -= nz * vn + vz * calm
      prev[i] = x[i]; prev[i + 1] = x[i + 1]; prev[i + 2] = x[i + 2]
      x[i] += vx * h; x[i + 1] += vy * h; x[i + 2] += vz * h
    }
  }

  function stretch(e: number) {
    const a = e0[e], b = e1[e], wa = w[a], wb = w[b]
    const i = a * 3, j = b * 3
    const dx = x[i] - x[j], dy = x[i + 1] - x[j + 1], dz = x[i + 2] - x[j + 2]
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (d < 1e-9) return
    // Film goes slack before it pushes: it buckles.
    const C = d - len[e]
    const s = C / (d * (wa + wb + (C > 0 ? 0.02 : 0.5)))
    x[i] -= dx * s * wa; x[i + 1] -= dy * s * wa; x[i + 2] -= dz * s * wa
    x[j] += dx * s * wb; x[j + 1] += dy * s * wb; x[j + 2] += dz * s * wb
  }

  function bend(e: number) {
    if (f1[e] < 0) return
    const a = e0[e], b = e1[e], c = o0[e], d = o1[e], K = e * 4
    const wa = w[a], wb = w[b], wc = w[c], wd = w[d]
    const k0 = kb[K], k1 = kb[K + 1], k2 = kb[K + 2], k3 = kb[K + 3]
    const W = wa * k0 * k0 + wb * k1 * k1 + wc * k2 * k2 + wd * k3 * k3
    if (W < 1e-6) return
    const t = (thick[a] + thick[b]) / (2 * NOMINAL)
    // Twice as firm as it looks: it is asked every other time.
    const soft = 1.3 / Math.max(0.06, t * t * t)
    const i = a * 3, j = b * 3, k = c * 3, l = d * 3
    const r = rest[e] * 0.5
    const s = -1 / (W + soft)
    const cx = (k0 * x[i] + k1 * x[j] + k2 * x[k] + k3 * x[l] - r * (nor[i] + nor[j])) * s
    const cy = (k0 * x[i + 1] + k1 * x[j + 1] + k2 * x[k + 1] + k3 * x[l + 1] - r * (nor[i + 1] + nor[j + 1])) * s
    const cz = (k0 * x[i + 2] + k1 * x[j + 2] + k2 * x[k + 2] + k3 * x[l + 2] - r * (nor[i + 2] + nor[j + 2])) * s
    x[i] += cx * k0 * wa; x[i + 1] += cy * k0 * wa; x[i + 2] += cz * k0 * wa
    x[j] += cx * k1 * wb; x[j + 1] += cy * k1 * wb; x[j + 2] += cz * k1 * wb
    x[k] += cx * k2 * wc; x[k + 1] += cy * k2 * wc; x[k + 2] += cz * k2 * wc
    x[l] += cx * k3 * wd; x[l + 1] += cy * k3 * wd; x[l + 2] += cz * k3 * wd
  }

  function solve(_h: number, k: number) {
    if (grip.on) {
      // Nothing may be further from the fingers than the film between them is long.
      const gx = grip.p[0], gy = grip.p[1], gz = grip.p[2]
      for (let v = 0; v < n; v++) {
        if (w[v] === 0) continue
        const lim = geo[v]
        if (lim === Infinity) continue
        const i = v * 3, dx = x[i] - gx, dy = x[i + 1] - gy, dz = x[i + 2] - gz
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 <= lim * lim) continue
        const s = lim / Math.sqrt(d2)
        x[i] = gx + dx * s; x[i + 1] = gy + dy * s; x[i + 2] = gz + dz * s
      }
    }
    if (k & 1) for (let i = nActive - 1; i >= 0; i--) stretch(active[i])
    else for (let i = 0; i < nActive; i++) { bend(active[i]); stretch(active[i]) }
    if (contact) for (let v = 0; v < n; v++) {
      if (w[v] === 0 || pieces[piece[v]]?.asleep) continue
      const i = v * 3
      // Away from where it dried it is lying on more film, or on the hand anew: keep a layer's room.
      const o = root[v] * 3, strayed = (x[i] - home[o]) ** 2 + (x[i + 1] - home[o + 1]) ** 2 + (x[i + 2] - home[o + 2]) ** 2 > 9e-6
      if (!contact(x[i], x[i + 1], x[i + 2], strayed ? 0.00062 : 0.0001, out)) continue
      // out: surface point, normal. Landing film grips what it lands on.
      const deep = (out[0] - x[i]) * out[3] + (out[1] - x[i + 1]) * out[4] + (out[2] - x[i + 2]) * out[5]
      x[i] += out[3] * deep; x[i + 1] += out[4] * deep; x[i + 2] += out[5] * deep
      const mx = x[i] - prev[i], my = x[i + 1] - prev[i + 1], mz = x[i + 2] - prev[i + 2]
      const mn = mx * out[3] + my * out[4] + mz * out[5]
      x[i] -= (mx - mn * out[3]) * 0.4; x[i + 1] -= (my - mn * out[4]) * 0.4; x[i + 2] -= (mz - mn * out[5]) * 0.4
    }
  }

  function after(h: number) {
    const inv = 1 / h
    for (let v = 0; v < n; v++) {
      const i = v * 3
      if (w[v] === 0) { vel[i] = vel[i + 1] = vel[i + 2] = 0; continue }
      vel[i] = (x[i] - prev[i]) * inv; vel[i + 1] = (x[i + 1] - prev[i + 1]) * inv; vel[i + 2] = (x[i + 2] - prev[i + 2]) * inv
      const s = vel[i] * vel[i] + vel[i + 1] * vel[i + 1] + vel[i + 2] * vel[i + 2]
      if (s > 4) { const k = 2 / Math.sqrt(s); vel[i] *= k; vel[i + 1] *= k; vel[i + 2] *= k }
    }
  }

  function normals() {
    for (let v = 0; v < n; v++) if (!bonded[v]) nor[v * 3] = nor[v * 3 + 1] = nor[v * 3 + 2] = 0
    for (let f = 0; f < F; f++) {
      const a = tri[f * 3], b = tri[f * 3 + 1], c = tri[f * 3 + 2]
      if (bonded[a] && bonded[b] && bonded[c]) continue
      const i = a * 3, j = b * 3, k = c * 3
      const ux = x[j] - x[i], uy = x[j + 1] - x[i + 1], uz = x[j + 2] - x[i + 2]
      const vx = x[k] - x[i], vy = x[k + 1] - x[i + 1], vz = x[k + 2] - x[i + 2]
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      if (!bonded[a]) { nor[i] += nx; nor[i + 1] += ny; nor[i + 2] += nz }
      if (!bonded[b]) { nor[j] += nx; nor[j + 1] += ny; nor[j + 2] += nz }
      if (!bonded[c]) { nor[k] += nx; nor[k + 1] += ny; nor[k + 2] += nz }
    }
    for (let v = 0; v < n; v++) if (!bonded[v]) {
      const i = v * 3, l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1
      nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l
    }
  }

  /** A sharp fold stays in it. */
  function set(dt: number) {
    const rate = Math.min(1, dt * 5)
    for (let q = 0; q < nBend; q++) {
      const e = active[q]
      if (f1[e] < 0) continue
      const a = e0[e] * 3, b = e1[e] * 3, c = o0[e] * 3, d = o1[e] * 3, K = e * 4
      let s = 0
      for (let i = 0; i < 3; i++) s += (kb[K] * x[a + i] + kb[K + 1] * x[b + i] + kb[K + 2] * x[c + i] + kb[K + 3] * x[d + i]) * (nor[a + i] + nor[b + i]) * 0.5
      const off = s - rest[e], y = 0.00016
      if (off > y) rest[e] += (off - y) * rate; else if (off < -y) rest[e] += (off + y) * rate
      if (rest[e] > 0.0005) rest[e] = 0.0005; else if (rest[e] < -0.0005) rest[e] = -0.0005
    }
  }

  function rest_(dt: number) {
    const held = grip.on ? piece[grip.v] : -1
    for (const p of pieces) {
      if (p.asleep || p.id === held) { p.still = 0; continue }
      let most = 0
      for (let v = 0; v < n; v++) if (piece[v] === p.id && w[v]) { const i = v * 3, s = vel[i] * vel[i] + vel[i + 1] * vel[i + 1] + vel[i + 2] * vel[i + 2]; if (s > most) most = s }
      p.still = most < 4e-5 ? p.still + dt : 0
      if (p.still > 0.6 && p.bonds === 0) { p.asleep = true; dirty = true; for (let v = 0; v < n; v++) if (piece[v] === p.id) vel[v * 3] = vel[v * 3 + 1] = vel[v * 3 + 2] = 0 }
    }
  }

  return {
    x, nor, uv, thick, bonded, free, load, root, rim, geo, piece, tri, area, gamma, damage, vel, w,
    e0, e1, o0, o1, f0, f1, fe,
    get n() { return n }, get faces() { return F }, get edges() { return E },
    get pieces() { return pieces }, get topo() { return topo }, get front() { return front.subarray(0, nFront) },
    get tore() { return tore }, get tearing() { return crack.on }, get active() { return nActive },
    breaks, grip,
    lay, step, normals,
    set contact(f: Contact | null) { contact = f },
    set wind(f: ((i: number, t: number) => number) | null) { wind = f },
    grab(v: number) {
      const i = v * 3
      if (grip.on) this.release()
      grip.v = v; grip.on = true
      for (let k = 0; k < 3; k++) { grip.p[k] = grip.target[k] = toward[k] = x[i + k]; grip.vel[k] = 0 }
      if (bonded[v]) letGo(v)
      w[v] = 0
      const p = pieces[piece[v]]
      if (p) p.asleep = false
      crack.on = false
      spread(v)
      dirty = true
    },
    release() {
      if (!grip.on) return
      grip.on = false
      w[grip.v] = bonded[grip.v] ? 0 : 1
      for (let k = 0; k < 3; k++) vel[grip.v * 3 + k] = grip.vel[k]
      grip.v = -1
      geo.fill(Infinity)
      crack.on = false
      grip.strain = 0
      dirty = true
    },
    /** While it is posed somebody else moves every point; afterwards it starts again flat and at rest. */
    get posed() { return posed },
    set posed(on: boolean) { if (posed && !on) { rest.fill(0); vel.fill(0); prev.set(x) } posed = on },
    letGo(v: number) { if (bonded[v]) { letGo(v); dirty = true } },
    touch() { dirty = true },
  }
}
export type Film = ReturnType<typeof makeFilm>

function heron(a: number, b: number, c: number) {
  const s = (a + b + c) / 2
  return Math.sqrt(Math.max(1e-16, s * (s - a) * (s - b) * (s - c)))
}

/** Distance at the third corner of a face from the distances at the other two, as a straight front would arrive. */
function across(dv: number, dp: number, vp: number, vq: number, pq: number) {
  // Lay v at the origin and p on the x axis, unfold the source below them, and measure to q.
  const qx = (vp * vp + vq * vq - pq * pq) / (2 * vp)
  const qy = Math.sqrt(Math.max(0, vq * vq - qx * qx))
  const sx = (vp * vp + dv * dv - dp * dp) / (2 * vp)
  const s2 = dv * dv - sx * sx
  if (s2 < 0) return Infinity
  const sy = -Math.sqrt(s2)
  // The straight line has to pass between v and p.
  const t = -sy / (qy - sy)
  const cx = sx + (qx - sx) * t
  if (cx < 0 || cx > vp) return Infinity
  return Math.hypot(qx - sx, qy - sy)
}
