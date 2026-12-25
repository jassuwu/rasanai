// A plain software renderer, so that sculpting never has to wait for the GPU.
import sharp from 'sharp'
import { add, clamp, cross, dot, mul, norm, sub, type V } from './sdf.ts'

export interface Paint { pos: Float32Array; nrm: Float32Array; idx: Uint32Array; col: Float32Array; glow?: number }
export interface Hairs { a: Float32Array; b: Float32Array; c: Float32Array; col: Float32Array }
export async function render(file: string, meshes: Paint[], hairs: Hairs | null, eye: V, to: V, fov: number, w = 900, h = 620, sun: V = [-0.35, 0.62, -0.7]) {
  const S = 2, W = w * S, H = h * S
  const z = norm(sub(to, eye)), x = norm(cross(z, [0, 1, 0])), y = cross(x, z)
  const k = H / 2 / Math.tan((fov * Math.PI) / 360)
  const depth = new Float32Array(W * H).fill(1e9), rgb = new Float32Array(W * H * 3)
  for (let i = 0; i < W * H; i++) { const v = 0.10 + 0.25 * (1 - Math.floor(i / W) / H); rgb[i * 3] = v * 1.1; rgb[i * 3 + 1] = v; rgb[i * 3 + 2] = v * 0.85 }
  const L = norm(sun)
  const project = (px: number, py: number, pz: number): V => { const q: V = [px - eye[0], py - eye[1], pz - eye[2]]; const d = dot(q, z); return [W / 2 + (dot(q, x) / d) * k, H / 2 - (dot(q, y) / d) * k, d] }
  for (const m of meshes) for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [m.idx[t], m.idx[t + 1], m.idx[t + 2]]
    const A = project(m.pos[a * 3], m.pos[a * 3 + 1], m.pos[a * 3 + 2]), B = project(m.pos[b * 3], m.pos[b * 3 + 1], m.pos[b * 3 + 2]), C = project(m.pos[c * 3], m.pos[c * 3 + 1], m.pos[c * 3 + 2])
    const area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])
    if (Math.abs(area) < 1e-9) continue
    const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0])))
    const y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])))
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const u = ((B[0] - px) * (C[1] - py) - (B[1] - py) * (C[0] - px)) / area, v = ((C[0] - px) * (A[1] - py) - (C[1] - py) * (A[0] - px)) / area, s = 1 - u - v
      if (u < 0 || v < 0 || s < 0) continue
      const d = u * A[2] + v * B[2] + s * C[2], i = py * W + px
      if (d >= depth[i]) continue
      depth[i] = d
      const n = norm([u * m.nrm[a * 3] + v * m.nrm[b * 3] + s * m.nrm[c * 3], u * m.nrm[a * 3 + 1] + v * m.nrm[b * 3 + 1] + s * m.nrm[c * 3 + 1], u * m.nrm[a * 3 + 2] + v * m.nrm[b * 3 + 2] + s * m.nrm[c * 3 + 2]])
      const key = Math.max(0, dot(n, L)), front = clamp(-dot(n, z)) * 0.55 + 0.12 + clamp(n[1]) * 0.15
      const e = m.glow ?? 0
      for (let q = 0; q < 3; q++) rgb[i * 3 + q] = (u * m.col[a * 3 + q] + v * m.col[b * 3 + q] + s * m.col[c * 3 + q]) * (key * 1.4 + front + e)
    }
  }
  if (hairs) for (let i = 0; i < hairs.a.length; i += 3) {
    const P = [hairs.a, hairs.b, hairs.c].map((q) => project(q[i], q[i + 1], q[i + 2]))
    const T = norm([hairs.c[i] - hairs.a[i], hairs.c[i + 1] - hairs.a[i + 1], hairs.c[i + 2] - hairs.a[i + 2]])
    const st = Math.sqrt(Math.max(0, 1 - dot(T, L) ** 2)), sv = Math.sqrt(Math.max(0, 1 - dot(T, z) ** 2))
    for (let s = 0; s < 2; s++) {
      const n = Math.ceil(Math.hypot(P[s + 1][0] - P[s][0], P[s + 1][1] - P[s][1])) + 1
      for (let j = 0; j < n; j++) {
        const f = j / n, X = Math.round(P[s][0] + (P[s + 1][0] - P[s][0]) * f), Y = Math.round(P[s][1] + (P[s + 1][1] - P[s][1]) * f), d = P[s][2] + (P[s + 1][2] - P[s][2]) * f
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue
        const q = Y * W + X
        if (d > depth[q] + 0.0005) continue
        depth[q] = d
        const along = (s + f) / 2, shade = 0.30 + 0.70 * along
        for (let c = 0; c < 3; c++) rgb[q * 3 + c] = hairs.col[i + c] * shade * (0.55 * sv + 0.75 * st)
      }
    }
  }
  const out = Buffer.alloc(w * h * 3)
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) for (let c = 0; c < 3; c++) {
    let s = 0
    for (let a = 0; a < S; a++) for (let b = 0; b < S; b++) s += rgb[((py * S + a) * W + px * S + b) * 3 + c]
    out[(py * w + px) * 3 + c] = Math.round(255 * Math.pow(clamp(s / (S * S)), 1 / 2.2))
  }
  await sharp(out, { raw: { width: w, height: h, channels: 3 } }).png().toFile(file)
  void add; void mul
}
