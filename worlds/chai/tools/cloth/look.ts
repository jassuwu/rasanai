// a small software picture of cloth and body, so a drape can be judged without loading the game
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
type Mesh = { p: ArrayLike<number>; i: ArrayLike<number>; c: [number, number, number]; two?: boolean }
export function picture(file: string, views: { meshes: Mesh[]; turn: number }[], W = 420, H = 760, y0 = 0.35, y1 = 1.85) {
  const w = W * views.length, px = new Uint8Array(w * H * 3).fill(24), k = H / (y1 - y0)
  views.forEach((view, n) => {
    const z = new Float32Array(W * H).fill(-1e9), co = Math.cos(view.turn), si = Math.sin(view.turn)
    for (const m of view.meshes) {
      const N = m.p.length / 3, nn = new Float32Array(m.p.length), q = new Float32Array(m.p.length)
      for (let i = 0; i < N; i++) { const x = m.p[i * 3], y = m.p[i * 3 + 1], zz = m.p[i * 3 + 2]; q[i * 3] = x * co + zz * si; q[i * 3 + 1] = y; q[i * 3 + 2] = -x * si + zz * co }
      const nor = (a: number, b: number, c: number) => { const ux = q[b * 3] - q[a * 3], uy = q[b * 3 + 1] - q[a * 3 + 1], uz = q[b * 3 + 2] - q[a * 3 + 2], vx = q[c * 3] - q[a * 3], vy = q[c * 3 + 1] - q[a * 3 + 1], vz = q[c * 3 + 2] - q[a * 3 + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx] }
      for (let t = 0; t < m.i.length; t += 3) { const [a, b, c] = [m.i[t], m.i[t + 1], m.i[t + 2]], f = nor(a, b, c); for (const v of [a, b, c]) for (let e = 0; e < 3; e++) nn[v * 3 + e] += f[e] }
      for (let i = 0; i < N; i++) { const l = Math.hypot(nn[i * 3], nn[i * 3 + 1], nn[i * 3 + 2]) || 1; for (let e = 0; e < 3; e++) nn[i * 3 + e] /= l }
      for (let t = 0; t < m.i.length; t += 3) {
        const v = [m.i[t], m.i[t + 1], m.i[t + 2]], X = v.map((a) => W / 2 + q[a * 3] * k), Y = v.map((a) => (y1 - q[a * 3 + 1]) * k)
        const d = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (Math.abs(d) < 1e-6) continue
        for (let y = Math.max(0, Math.ceil(Math.min(...Y))); y <= Math.min(H - 1, Math.max(...Y)); y++) for (let x = Math.max(0, Math.ceil(Math.min(...X))); x <= Math.min(W - 1, Math.max(...X)); x++) {
          const b = ((x - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (y - Y[0])) / d, c = ((X[1] - X[0]) * (y - Y[0]) - (x - X[0]) * (Y[1] - Y[0])) / d, a = 1 - b - c
          if (a < 0 || b < 0 || c < 0) continue
          const zz = a * q[v[0] * 3 + 2] + b * q[v[1] * 3 + 2] + c * q[v[2] * 3 + 2]; if (zz <= z[y * W + x]) continue
          z[y * W + x] = zz
          let nx = 0, ny = 0, nz = 0; [a, b, c].forEach((s, e) => { nx += s * nn[v[e] * 3]; ny += s * nn[v[e] * 3 + 1]; nz += s * nn[v[e] * 3 + 2] })
          const back = nz < 0; if (back) { nx = -nx; ny = -ny; nz = -nz }
          const l = Math.hypot(nx, ny, nz) || 1, lit = Math.max(0, (nx * -0.55 + ny * 0.45 + nz * 0.7) / l) * 0.85 + 0.12 + Math.max(0, nx / l) ** 2 * 0.25
          for (let e = 0; e < 3; e++) px[(y * w + n * W + x) * 3 + e] = Math.min(255, m.c[e] * lit * (back && m.two ? 0.55 : 1))
        }
      }
    }
  })
  const raw = Buffer.alloc((w * 3 + 1) * H); for (let y = 0; y < H; y++) Buffer.from(px.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1)
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let e = 0; e < 8; e++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (t: string, d: Buffer) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b }
  const h = Buffer.alloc(13); h.writeUInt32BE(w); h.writeUInt32BE(H, 4); h[8] = 8; h[9] = 2
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))
}
