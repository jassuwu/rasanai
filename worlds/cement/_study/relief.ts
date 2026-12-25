// Offline look at the physics: bun worlds/cement/_study/relief.ts [minute] . No browser, no lighting tricks.


import { DX, N, Slab, SIZE } from '../field.ts'

export type Pt = [number, number]
/** A plain hand: a few letters as polylines on a 0..1 box, y down. */
const GLYPH: Record<string, Pt[][]> = {
  m: [[[0, 1], [0.02, 0.35], [0.05, 0.55], [0.22, 0.35], [0.36, 0.42], [0.4, 1]], [[0.4, 0.6], [0.58, 0.36], [0.74, 0.42], [0.8, 1]]],
  a: [[[0.62, 0.42], [0.36, 0.36], [0.1, 0.62], [0.2, 0.95], [0.46, 0.9], [0.62, 0.6], [0.62, 0.4], [0.62, 0.8], [0.76, 1]]],
  y: [[[0.05, 0.38], [0.14, 0.75], [0.36, 0.85], [0.58, 0.4]], [[0.58, 0.38], [0.5, 0.9], [0.32, 1.4], [0.05, 1.35]]],
  l: [[[0.1, 0.05], [0.12, 0.8], [0.26, 1]]],
  r: [[[0.1, 0.38], [0.12, 1]], [[0.12, 0.6], [0.3, 0.38], [0.48, 0.42]]],
  o: [[[0.4, 0.38], [0.12, 0.55], [0.14, 0.9], [0.42, 1], [0.64, 0.8], [0.6, 0.48], [0.36, 0.37]]],
}
function curve(p: Pt[]): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]
    for (let k = 0; k < 14; k++) {
      const t = k / 14, t2 = t * t, t3 = t2 * t
      out.push([0, 1].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t2 + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t3)) as Pt)
    }
  }
  out.push(p[p.length - 1])
  return out
}
export function write(s: Slab, minute: number, tool: number, text: string, x: number, y: number, size: number, depth: number) {
  for (const ch of text) {
    for (const line of GLYPH[ch] ?? []) {
      const pts = curve(line)
      s.begin(minute)
      let [px, py] = pts[0]
      s.drag(tool, x + px * size, y + py * size, 0, x + px * size, y + py * size, depth * 0.6)
      s.drag(tool, x + px * size, y + py * size, depth * 0.6, x + px * size, y + py * size, depth)
      for (const [qx, qy] of pts) { s.drag(tool, x + px * size, y + py * size, depth, x + qx * size, y + qy * size, depth); px = qx; py = qy }
      s.lift(tool, x + px * size, y + py * size, depth)
      s.finish()
    }
    x += size * (ch === 'm' ? 1.0 : ch === 'l' ? 0.45 : 0.85)
  }
}

export async function render(s: Slab, name: string, x: number, y: number, w: number, h: number, zoom = 1, elev = 0.38) {
  const X0 = Math.floor(x / DX), Y0 = Math.floor(y / DX), W = Math.floor(w / DX), Hh = Math.floor(h / DX)
  const half = new Uint16Array(N * N), state = new Uint8Array(N * N * 4)
  s.compose(0, 0, N - 1, N - 1, half, state)
  const Z = new Float32Array(N * N)
  for (let i = 0; i < Z.length; i++) { const v = half[i], e = (v >> 10) & 31, m = v & 1023; Z[i] = (v & 0x8000 ? -1 : 1) * (e ? (1 + m / 1024) * 2 ** (e - 15) : 0) }
  const out = Buffer.alloc(W * Hh * 3)
  const lx = -0.62, ly = -0.78, lz = elev, ll = Math.hypot(lx, ly, lz)
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const c = Math.min(N - 2, Math.max(1, X0 + i)), r = Math.min(N - 2, Math.max(1, Y0 + j)), k = r * N + c
    const gx = (Z[k + 1] - Z[k - 1]) / (2 * DX), gy = (Z[k + N] - Z[k - N]) / (2 * DX), nl = Math.hypot(gx, gy, 1)
    let d = Math.max(0, (-gx * lx - gy * ly + lz) / (nl * ll))
    let sh = 1
    for (let t = 1.5; t < 60; t *= 1.09) {
      const sx = c + (lx * t) / 1, sy = r + (ly * t) / 1
      if (sx < 1 || sy < 1 || sx > N - 2 || sy > N - 2) break
      const z = Z[Math.floor(sy) * N + Math.floor(sx)], ray = Z[k] + lz * t * DX
      sh = Math.min(sh, Math.max(0, 0.5 + ((ray - z) / (t * DX)) * 14))
    }
    const st = k * 4
    const base = 0.4 - state[st + 1] / 255 * 0.08 + state[st] / 255 * 0.03
    const v = base * (d * sh * 2.1 + 0.16 * (1 / nl) ** 0.5)
    const o = (j * W + i) * 3, stone = state[st + 2] / 255
    const g = (q: number) => Math.min(255, 255 * Math.pow(q, 1 / 2.2))
    out[o] = g(v * (1 + stone * 0.25)); out[o + 1] = g(v * (0.985 + stone * 0.05)); out[o + 2] = g(v * (0.94 - stone * 0.15))
  }
  const dir = new URL('../../../.shots/cement/study/', import.meta.url).pathname
  const { mkdirSync } = await import('node:fs'), sharp = (await import('sharp')).default
  mkdirSync(dir, { recursive: true })
  await sharp(out, { raw: { width: W, height: Hh, channels: 3 } }).resize(Math.round(W * zoom)).png().toFile(dir + name + '.png')
  console.log(dir + name + '.png')
}

if (import.meta.main) {
  const hours = (process.argv[2] ?? '8,12.5,19,22.5').split(',').map(Number)
  for (const h of hours) {
    const cpu = () => process.cpuUsage().user / 1000
    let t = cpu()
    const s = new Slab(20000)
    const t1 = cpu() - t
    t = cpu()
    const D = Number(process.argv[3] ?? (h < 9 ? 14 : h < 15 ? 9 : h < 20 ? 4.5 : 1.2))
    write(s, h * 60, 0, 'maya', 480, 520, 110, D)
    write(s, h * 60, 1, 'roy', 540, 690, 110, D * 0.8)
    write(s, h * 60, 2, 'lola', 540, 480, 50, D * 0.4)
    console.log(h, 'new', t1.toFixed(0), 'ms, strokes', (cpu() - t).toFixed(0), 'ms')
    await render(s, 'h' + h, 460, 460, 460, 400, 1.6)
  }
}
void SIZE
