// hangs a rectangle of wool on each man, held shut in his left fist, and lets it settle: bun drape.ts [who]
import { readFileSync, writeFileSync } from 'node:fs'
import { picture } from './look.ts'
/** Where the half-done work lies: nothing in here is shipped. */
const WORK = new URL('../../../../.shots/chai/cloth/', import.meta.url).pathname
const bodies = JSON.parse(readFileSync(WORK + 'bodies.json', 'utf8'))
const fine = process.argv.includes('fine')
export const NU = fine ? 84 : 60, NV = fine ? 44 : 32
type V = [number, number, number]
interface Cut { wide: number; long: number; hold: number; slack: number; fist: V; seed: number; outFirst?: true }
const CUTS: Record<string, Cut> = {
  kabir: { wide: 1.78, long: 1.02, hold: 0.52, slack: 0.03, fist: [0.04, 1.345, 0.262], seed: 3, outFirst: true },
  dev: { wide: 1.62, long: 0.9, hold: 0.5, slack: 0.02, fist: [0.04, 1.33, 0.262], seed: 8 },
  gopal: { wide: 2.08, long: 1.0, hold: 0.55, slack: 0.03, fist: [0.04, 1.325, 0.27], seed: 15 },
}
const only = process.argv.slice(2).find((a) => a !== 'fine')
for (const man of bodies) {
  if (only && man.id !== only) continue
  const cut = CUTS[man.id], began = performance.now()
  const names: string[] = man.names, owner: string[] = man.owner.map((o: number) => names[o])
  const nB = owner.length
  // what the wool lies on: everything but the hands, which come out of it, and in the later poses the right forearm's end
  const isHand = (n: string, s: string) => n === 'hand' + s || new RegExp(`(thumb|index|middle|ring|little)\\d${s}`).test(n)
  const normals = (p: number[]) => { const n = new Float32Array(p.length), I = man.index; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const v of [a, b, c]) { n[v] += x; n[v + 1] += y; n[v + 2] += z } } for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l } return n }
  const P = man.poses.map((q: any) => ({ p: Float32Array.from(q.body), n: normals(q.body), bones: q.bones }))
  const counts = Array.from({ length: nB }, (_, i) => { const y = P[0].p[i * 3 + 1]; return y > 0.5 && !isHand(owner[i], 'L') && !isHand(owner[i], 'R') && owner[i] !== 'jaw' })
  // under the wool at first; once it holds a glass the right hand is out in the open
  const live: number[] = []; const wear = (hand: boolean) => { live.length = 0; counts.forEach((c, i) => { if (c || (hand && isHand(owner[i], 'R'))) live.push(i) }) }; wear(true)
  const bx = new Float32Array(nB * 3), bn = new Float32Array(nB * 3)
  /** Things sorted into cells, looked up in the eight cells round a point. */
  const cells = (size: number, many: number) => {
    const X = Math.ceil(2.4 / size), Y = Math.ceil(1.6 / size), Z = Math.ceil(2.4 / size), head = new Int32Array(X * Y * Z).fill(-1), next = new Int32Array(many), used: number[] = []
    const c = (v: number, o: number, m: number) => Math.min(m - 1, Math.max(0, Math.floor((v + o) / size)))
    return {
      clear() { for (const i of used) head[i] = -1; used.length = 0 },
      add(i: number, x: number, y: number, z: number) { const k = (c(x, 1.2, X) * Y + c(y, -0.2, Y)) * Z + c(z, 1.2, Z); if (head[k] < 0) used.push(k); next[i] = head[k]; head[k] = i },
      head, next, Y, Z, x: (v: number) => c(v - size / 2, 1.2, X - 1), y: (v: number) => c(v - size / 2, -0.2, Y - 1), z: (v: number) => c(v - size / 2, 1.2, Z - 1),
    }
  }
  const grid = cells(0.08, nB)
  const bodyAt = (a: number, b: number, k: number, g: number) => {
    grid.clear()
    for (const i of live) {
      for (let e = 0; e < 3; e++) { bx[i * 3 + e] = P[a].p[i * 3 + e] * (1 - k) + P[b].p[i * 3 + e] * k; bn[i * 3 + e] = P[a].n[i * 3 + e] * (1 - k) + P[b].n[i * 3 + e] * k }
      bx[i * 3] = 0.02 + (bx[i * 3] - 0.02) * g; bx[i * 3 + 2] = -0.01 + (bx[i * 3 + 2] + 0.01) * g
      grid.add(i, bx[i * 3], bx[i * 3 + 1], bx[i * 3 + 2])
    }
  }
  const n = (NU + 1) * (NV + 1), x = new Float32Array(n * 3), old = new Float32Array(n * 3), inv = new Float32Array(n).fill(1)
  const at = (u: number, v: number) => v * (NU + 1) + u, du = cut.wide / NU, dv = cut.long / NV
  // --- how it starts: gathered round the neck and into the fist, hanging straight down, the man inside thin as a pole
  const F = cut.fist, back: V[] = [[0.025, 1.555, -0.1], [0.085, 1.555, -0.075], [0.122, 1.535, -0.005], [0.108, 1.475, 0.1], [F[0] + 0.012, F[1], F[2]]]
  const way = (side: number) => { const pts = back.map((q) => [side > 0 ? q[0] : 0.05 - q[0], q[1], q[2]] as V); pts[4] = [F[0] + side * 0.012, F[1], F[2]]; return pts }
  const along = (pts: V[], s: number, total: number): V => { const len = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1], q[2] - pts[i][2])), sum = len.reduce((a, b) => a + b); let d = (s / total) * sum; for (let i = 0; i < len.length; i++) { if (d <= len[i] || i === len.length - 1) { const k = d / len[i]; return [0, 1, 2].map((e) => pts[i][e] + (pts[i + 1][e] - pts[i][e]) * k) as V } d -= len[i] } return pts[4] }
  const L = way(1), R = way(-1)
  let seed = cut.seed; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const collar: number[] = [], where: V[] = [], grip: number[] = []
  for (let u = 0; u <= NU; u++) {
    const s = (u / NU - 0.5) * cut.wide, a = Math.abs(s), side = s < 0 ? -1 : 1, W = side > 0 ? L : R
    const top: V = a <= cut.hold ? along(W, a, cut.hold) : [F[0] + side * (0.012 + (a - cut.hold) * 0.55), F[1] - (a - cut.hold) * 0.1, F[2] + (a - cut.hold) * 0.82]
    if (a < cut.hold * 0.8) { collar.push(u); where.push([...top]); grip.push(Math.min(1, (cut.hold * 0.8 - a) / (cut.hold * 0.25))) }
    const out: V = a <= cut.hold ? [top[0] - 0.025, 0, top[2]] : [0, 0, 0]
    for (let v = 0; v <= NV; v++) { const i = at(u, v) * 3, d = v * dv; x[i] = top[0] + out[0] * d * 0.12 + (rnd() - 0.5) * 0.002; x[i + 1] = top[1] - d; x[i + 2] = top[2] + out[2] * d * 0.12 + (rnd() - 0.5) * 0.002 }
  }
  old.set(x)
  const uL = Math.round((cut.hold / cut.wide + 0.5) * NU), uR = Math.round((-cut.hold / cut.wide + 0.5) * NU)
  // --- threads. Wool gives a little on the bias and resists being folded sharply
  const cs: number[] = [], rest: number[] = [], soft: number[] = []
  const tie = (a: number, b: number, r: number, k: number) => { cs.push(a, b); rest.push(r); soft.push(k) }
  for (let v = 0; v <= NV; v++) for (let u = 0; u <= NU; u++) {
    if (u < NU) tie(at(u, v), at(u + 1, v), du, 1); if (v < NV) tie(at(u, v), at(u, v + 1), dv, 1)
    if (u < NU && v < NV) { const d = Math.hypot(du, dv); tie(at(u, v), at(u + 1, v + 1), d, 0.25); tie(at(u + 1, v), at(u, v + 1), d, 0.25) }
    if (u < NU - 2) tie(at(u, v), at(u + 3, v), du * 3, -0.008); if (v < NV - 2) tie(at(u, v), at(u, v + 3), dv * 3, -0.012)
  }
  const C = Int32Array.from(cs), Rr = Float32Array.from(rest), S = Float32Array.from(soft)
  const push = new Float32Array(n * 4), THICK = 0.013
  const feel = () => {
    for (let i = 0; i < n; i++) {
      const px = x[i * 3], py = x[i * 3 + 1], pz = x[i * 3 + 2]; push[i * 4 + 3] = 9
      const cx = grid.x(px), cy = grid.y(py), cz = grid.z(pz)
      let w = 0, f = 0, nx = 0, ny = 0, nz = 0
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) { for (let j = grid.head[((cx + a) * grid.Y + cy + b) * grid.Z + cz + c]; j >= 0; j = grid.next[j]) { const dx = px - bx[j * 3], dy = py - bx[j * 3 + 1], dz = pz - bx[j * 3 + 2], q = dx * dx + dy * dy + dz * dz; if (q > 0.0036) continue; const k = Math.exp(-q / 0.0006); w += k; f += k * (dx * bn[j * 3] + dy * bn[j * 3 + 1] + dz * bn[j * 3 + 2]); nx += k * bn[j * 3]; ny += k * bn[j * 3 + 1]; nz += k * bn[j * 3 + 2] } }
      if (w < 1e-6) continue
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; f /= w
      // a plane to stay in front of, good until the next look
      push[i * 4] = nx; push[i * 4 + 1] = ny; push[i * 4 + 2] = nz; push[i * 4 + 3] = f - (px * nx + py * ny + pz * nz)
    }
  }
  const near = cells(0.036, n), pairs: number[] = [], TH = 0.0125
  const crowd = () => {
    near.clear(); pairs.length = 0
    for (let i = 0; i < n; i++) {
      const X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], cx = near.x(X), cy = near.y(Y), cz = near.z(Z), ui = i % (NU + 1), vi = (i / (NU + 1)) | 0
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) for (let j = near.head[((cx + a) * near.Y + cy + b) * near.Z + cz + c]; j >= 0; j = near.next[j]) { const dx = X - x[j * 3], dy = Y - x[j * 3 + 1], dz = Z - x[j * 3 + 2]; if (dx * dx + dy * dy + dz * dz < 0.0003 && (Math.abs((j % (NU + 1)) - ui) > 1 || Math.abs(((j / (NU + 1)) | 0) - vi) > 1)) pairs.push(i, j) }
      near.add(i, X, Y, Z)
    }
  }
  const pull = (i: number, tx: number, ty: number, tz: number, k: number) => { x[i * 3] += (tx - x[i * 3]) * k; x[i * 3 + 1] += (ty - x[i * 3 + 1]) * k; x[i * 3 + 2] += (tz - x[i * 3 + 2]) * k }
  const h = 1 / 480
  /** Runs for a while with the man going from pose a to pose b; `hang` is how far the right edge has been taken by his forearm. */
  const run = (seconds: number, a: number, b: number, grow: (k: number) => number, move: (k: number) => number, hang: [number, number], arm: [number, number], drag: number) => {
    const steps = Math.round(seconds / h)
    for (let s = 0; s < steps; s++) {
      const k = s / steps
      if (s % 6 === 0) { if (s === 0 || a !== b || grow(k) < 1) bodyAt(a, b, move(k), grow(k)); feel(); crowd() }
      for (let i = 0; i < n * 3; i++) { const v = (x[i] - old[i]) * drag; old[i] = x[i]; x[i] += v + (i % 3 === 1 ? -9.8 * h * h : 0) }
      for (let c = 0; c < Rr.length; c++) {
        const i = C[c * 2] * 3, j = C[c * 2 + 1] * 3, dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6
        let q = (d - Rr[c]) / d
        if (S[c] < 0) { if (q > 0) q *= 0.2; else q *= -S[c] } else q *= S[c] * (q < 0 ? 0.35 : 1)
        q *= 0.5; x[i] += dx * q; x[i + 1] += dy * q; x[i + 2] += dz * q; x[j] -= dx * q; x[j + 1] -= dy * q; x[j + 2] -= dz * q
      }
      for (let c = 0; c < pairs.length; c += 2) { const i = pairs[c] * 3, j = pairs[c + 1] * 3, dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; if (d < TH) { const q = ((d - TH) / d) * 0.25; x[i] += dx * q; x[i + 1] += dy * q; x[i + 2] += dz * q; x[j] -= dx * q; x[j + 1] -= dy * q; x[j + 2] -= dz * q } }
      for (let i = 0; i < n; i++) {
        const o = push[i * 4 + 3]; if (o === 9) continue
        const nx = push[i * 4], ny = push[i * 4 + 1], nz = push[i * 4 + 2], f = o + x[i * 3] * nx + x[i * 3 + 1] * ny + x[i * 3 + 2] * nz
        if (f > THICK || f < -0.09) continue
        const g = Math.min(0.004, THICK - f); x[i * 3] += nx * g; x[i * 3 + 1] += ny * g; x[i * 3 + 2] += nz * g
        // wool on wool hardly slides
        const vx = x[i * 3] - old[i * 3], vy = x[i * 3 + 1] - old[i * 3 + 1], vz = x[i * 3 + 2] - old[i * 3 + 2], vn = vx * nx + vy * ny + vz * nz
        old[i * 3] += (vx - vn * nx) * 0.3; old[i * 3 + 1] += (vy - vn * ny) * 0.3; old[i * 3 + 2] += (vz - vn * nz) * 0.3
      }
      collar.forEach((u, i) => pull(at(u, 0), ...where[i], 0.35 * grip[i]))
      // the fist
      for (const [u0, sd] of [[uL, 1], [uR, -1]]) for (let e = -1; e <= 1; e++) for (let v = 0; v < 2; v++) pull(at(u0 + e, v), F[0] + sd * 0.007 + e * 0.004 * sd, F[1] - v * 0.012, F[2] - v * 0.006, 0.5)
      // the edge that lies over the right forearm
      const m = hang[0] + (hang[1] - hang[0]) * move(k)
      if (m > 0) {
        const pa = P[a].bones, pb = P[b].bones, q = move(k), el = [0, 1, 2].map((e) => pa.forearmR[e] * (1 - q) + pb.forearmR[e] * q), wr = [0, 1, 2].map((e) => pa.handR[e] * (1 - q) + pb.handR[e] * q)
        const f = arm[0] + (arm[1] - arm[0]) * q, tx = el[0] + (wr[0] - el[0]) * f - 0.052, ty = el[1] + (wr[1] - el[1]) * f + 0.03, tz = el[2] + (wr[2] - el[2]) * f - 0.005
        const reach = Math.hypot(tx - F[0], ty - F[1], tz - F[2]), uE = Math.max(1, Math.round(uR - (reach * 1.04) / du))
        for (let e = -1; e <= 1; e++) pull(at(uE + e, 0), tx - Math.abs(e) * 0.004, ty - Math.abs(e) * 0.01, tz + e * 0.012, 0.08 * m)
      }
    }
  }
  const say = (w: string) => console.log(man.id, w, ((performance.now() - began) / 1000).toFixed(1) + ' s, cpu', (process.cpuUsage().user / 1e6).toFixed(1))
  const smooth = (k: number) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k) }
  const shapes: Float32Array[] = []
  const shape = (n = shapes.length) => { shapes[n] = x.slice(); say('shape ' + (n + 1)) }
  /** From one pose to another and a while to settle: how hard the edge is held on the forearm, and how far down it. */
  const hang = (from: number, to: number, seconds: number, hold: [number, number], arm: [number, number]) => {
    x.set(shapes[from]); old.set(x)
    run(seconds, from, to, () => 1, (k) => smooth(k), hold, arm, 0.996); run(0.6, to, to, () => 1, () => 1, [hold[1], hold[1]], [arm[1], arm[1]], 0.99); calm(3); shape(to)
  }
  /** Irons out what is smaller than the threads can tell. */
  const calm = (times: number) => { for (let r = 0; r < times; r++) { const y = x.slice(); for (let v = 0; v <= NV; v++) for (let u = 0; u <= NU; u++) for (let e = 0; e < 3; e++) { const g = (a: number, b: number) => y[at(a, b) * 3 + e]; let s = 0, w = 0; if (u > 0 && u < NU) { s += g(u - 1, v) + g(u + 1, v); w += 2 } if (v > 0 && v < NV) { s += g(u, v - 1) + g(u, v + 1); w += 2 } if (w) x[at(u, v) * 3 + e] += (s / w - g(u, v)) * 0.5 } } old.set(x) }
  run(1.0, 0, 0, (k) => 0.22 + 0.78 * smooth(k * 1.1), () => 0, [0, 0], [0.6, 0.6], 0.997)
  run(1.6, 0, 0, () => 1, () => 0, [0, 0], [0.6, 0.6], 0.9985)
  run(0.4, 0, 0, () => 1, () => 0, [0, 0], [0.6, 0.6], 0.985); calm(4)
  shapes.push(x.slice()); say('shape ' + shapes.length)
  wear(false)
  if (cut.outFirst) {
    // straight to the chest the edge slid under his elbow and the hand came through the wool. Out to you it lies right, and from there it stays
    hang(0, 3, 1.2, [0, 7], [0.95, 0.95])
    hang(3, 1, 0.8, [7, 7], [0.95, 0.9])
    hang(3, 2, 0.7, [7, 7], [0.95, 0.8])
  } else {
    hang(0, 1, 0.8, [0, 1], [0.6, 0.6])
    hang(1, 2, 0.7, [1, 1], [0.6, 0.42])
    hang(1, 3, 0.7, [1, 1], [0.6, 0.5])
  }
  const index: number[] = []
  for (let v = 0; v < NV; v++) for (let u = 0; u < NU; u++) { const a = at(u, v), b = a + 1, c = a + NU + 1; index.push(a, b, c, b, c + 1, c) }
  writeFileSync(`${WORK}${man.id}.bin`, Buffer.concat(shapes.map((q) => Buffer.from(Int16Array.from(q, (e) => Math.round(e * 8000)).buffer))))
  let worst = 0; for (let c = 0; c < Rr.length; c++) if (S[c] === 1) { const i = C[c * 2] * 3, j = C[c * 2 + 1] * 3; worst = Math.max(worst, Math.hypot(x[j] - x[i], x[j + 1] - x[i + 1], x[j + 2] - x[i + 2]) / Rr[c]) }
  const flesh = (q: number) => [{ p: man.poses[q].body, i: man.index, c: [150, 150, 160] as V }, { p: man.poses[q].head, i: man.headIndex, c: [150, 105, 80] as V }]
  const wool = (q: number) => ({ p: shapes[q], i: index, c: [196, 150, 104] as V, two: true })
  picture(`${WORK}${man.id}.png`, [{ meshes: [...flesh(0), wool(0)], turn: 0 }, { meshes: [...flesh(0), wool(0)], turn: -0.7 }, { meshes: [...flesh(1), wool(1)], turn: 0 }, { meshes: [...flesh(1), wool(1)], turn: 0.6 }, { meshes: [...flesh(2), wool(2)], turn: 0 }, { meshes: [...flesh(3), wool(3)], turn: 0 }, { meshes: [...flesh(3), wool(3)], turn: 0.6 }])
  console.log(man.id, 'longest thread', worst.toFixed(2), ((performance.now() - began) / 1000).toFixed(1) + ' s')
}
