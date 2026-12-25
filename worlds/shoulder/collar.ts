import * as THREE from 'three/webgpu'
import { clamp, smooth } from '@core/feel'

/** What sits between your scarf of a collar and your coat, so that there is somebody in the coat when you look down. */

const ROUND = 96, RINGS = 16, IN = 0.105, OUT = 0.235, UNDER = 0.013

/**
 * The jumper under the coat: a yoke of knitting from inside the collar to well under the cloth. It has no shape of its
 * own. It is laid just beneath the coat as that was cut, and moves with the same bones, so it can never come through.
 */
export function jumper(coat: THREE.BufferGeometry, neck: readonly [number, number, number], loop: (a: number, r: number) => number): THREE.BufferGeometry {
  const P = coat.getAttribute('position'), N = coat.getAttribute('normal'), SI = coat.getAttribute('skinIndex'), SW = coat.getAttribute('skinWeight')
  const W = ROUND, H = RINGS, top = new Float32Array(W * H).fill(-9), sum = new Float32Array(W * H), low = new Float32Array(W * H), step = (OUT - IN) / (H - 1)
  const near: number[] = []
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i) - neck[0], y = P.getY(i) - neck[1], z = P.getZ(i) - neck[2], r = Math.hypot(x, z)
    if (r > OUT + 0.02 || r < 0.08 || y < -0.24 || y > 0.12) continue
    near.push(i)
    const ny = N.getY(i)
    if (ny < 0.16) continue
    // Each vertex speaks for the cloth around it, along its own slope: half a finger under, measured through the cloth.
    const a0 = Math.round((Math.atan2(x, -z) / (Math.PI * 2) + 1) * W), k0 = Math.round((r - IN) / step)
    for (let k = Math.max(0, k0 - 1); k <= Math.min(H - 1, k0 + 1); k++) for (let da = -2; da <= 2; da++) {
      const a = (((a0 + da) % W) + W) % W, g = (a / W) * Math.PI * 2, q = IN + k * step, dx = Math.sin(g) * q - x, dz = -Math.cos(g) * q - z, d2 = dx * dx + dz * dz
      if (d2 > 0.012 * 0.012) continue
      const w = Math.exp(-d2 / 3e-5), j = a + k * W
      sum[j] += w; low[j] += w * (y - (N.getX(i) * dx + N.getZ(i) * dz) / ny - UNDER / Math.max(0.3, ny))
    }
  }
  for (let j = 0; j < W * H; j++) if (sum[j] > 0.02) top[j] = low[j] / sum[j]
  // From the collar outwards to where the coat begins, and from there on along it.
  const y = new Float32Array(W * H)
  for (let a = 0; a < W; a++) {
    const ang = (a / W) * Math.PI * 2
    let first = H - 1
    for (let k = H - 1; k >= 0 && top[a + k * W] > -5; k--) first = k
    const from = loop(ang, IN), to = top[a + first * W] > -5 ? top[a + first * W] : from - 0.05
    for (let k = 0; k < H; k++) y[a + k * W] = k >= first ? top[a + k * W] : from + (to - from) * Math.pow(k / Math.max(1, first), 1.25)
  }
  for (let pass = 0; pass < 5; pass++) {
    const s = y.slice()
    for (let k = 1; k < H; k++) for (let a = 0; a < W; a++) {
      const up = s[a + Math.min(H - 1, k + 1) * W], dn = s[a + (k - 1) * W], l = s[((a + W - 1) % W) + k * W], r = s[((a + 1) % W) + k * W]
      y[a + k * W] = Math.min(s[a + k * W] * 0.4 + (up + dn + l + r) * 0.15, top[a + k * W] > -5 ? top[a + k * W] + 0.002 : 9)
    }
  }
  // The cloth in slices like a cake: the nearest thread is never more than a few slices away.
  const slices: number[][] = Array.from({ length: W }, () => [])
  for (const i of near) { const x = P.getX(i) - neck[0], z = P.getZ(i) - neck[2]; slices[Math.floor((Math.atan2(x, -z) / (Math.PI * 2) + 1) * W) % W].push(x, P.getY(i) - neck[1], z, i) }
  const n = (W + 1) * H, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), idx: number[] = []
  for (let k = 0; k < H; k++) for (let a = 0; a <= W; a++) {
    const j = a + k * (W + 1), ang = (a / W) * Math.PI * 2, r = IN + (k / (H - 1)) * (OUT - IN)
    const x = Math.sin(ang) * r, z = -Math.cos(ang) * r, h = y[(a % W) + k * W]
    pos.set([neck[0] + x, neck[1] + h, neck[2] + z], j * 3)
    // ribs run out from the neck, and there are a whole number of them
    uv.set([r / 0.005, (a / W) * 188], j * 2)
    let best = 9, who = near[0]
    for (let da = -6; da <= 6; da++) {
      const c = slices[(a + da + W) % W]
      for (let i = 0; i < c.length; i += 4) { const p = c[i] - x, q = c[i + 1] - h, s = c[i + 2] - z, d = p * p + q * q + s * s; if (d < best) { best = d; who = c[i + 3] } }
    }
    for (let q = 0; q < 4; q++) { si[j * 4 + q] = SI.getComponent(who, q); sw[j * 4 + q] = SW.getComponent(who, q) }
    if (k < H - 1 && a < W) idx.push(j, j + 1, j + W + 1, j + 1, j + W + 2, j + W + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4))
  g.setIndex(idx)
  g.computeVertexNormals()
  const M = g.getAttribute('normal')
  for (let k = 0; k < H; k++) { const a = k * (W + 1), b = a + W, v = new THREE.Vector3(M.getX(a) + M.getX(b), M.getY(a) + M.getY(b), M.getZ(a) + M.getZ(b)).normalize(); M.setXYZ(a, v.x, v.y, v.z); M.setXYZ(b, v.x, v.y, v.z) }
  g.computeTangents()
  return g
}

/** The turned edge of cut cloth. Without it a coat ends as thin as paper, and that is what makes a hole look like a hole. */
export function hem(coat: THREE.BufferGeometry, near: (x: number, y: number, z: number) => boolean, thick = 0.0042, iron = 2): THREE.BufferGeometry {
  const P = coat.getAttribute('position'), N = coat.getAttribute('normal'), SI = coat.getAttribute('skinIndex'), SW = coat.getAttribute('skinWeight'), ix = coat.index!, n = P.count
  const once = new Map<number, [number, number]>()
  for (let i = 0; i < ix.count; i += 3) for (let k = 0; k < 3; k++) {
    const a = ix.getX(i + k), b = ix.getX(i + ((k + 1) % 3)), key = Math.min(a, b) * n + Math.max(a, b)
    if (once.has(key)) once.delete(key); else once.set(key, [a, b])
  }
  const next = new Map<number, number>()
  for (const [a, b] of once.values()) if (near(P.getX(a), P.getY(a), P.getZ(a)) && near(P.getX(b), P.getY(b), P.getZ(b))) next.set(a, b)
  // the longest unbroken run is the edge, anything else is a stray thread
  let line: number[] = []
  const heads = new Set(next.values())
  for (const start of [...[...next.keys()].filter((k) => !heads.has(k)), ...next.keys()]) {
    const run = [start], been = new Set(run)
    for (let at = next.get(start); at !== undefined && !been.has(at); at = next.get(at)) { run.push(at); been.add(at) }
    if (run.length > line.length) line = run
    if (line.length > next.size * 0.6) break
  }
  const V = (i: number) => new THREE.Vector3(P.getX(i), P.getY(i), P.getZ(i))
  // evenly spaced, and a little steadier than the scissors were
  const path = [line[0]]
  for (const i of line) if (V(i).distanceTo(V(path[path.length - 1])) > 0.006) path.push(i)
  const closed = V(path[0]).distanceTo(V(path[path.length - 1])) < 0.02, m = path.length, S = 8
  let mid = path.map(V)
  for (let pass = 0; pass < iron; pass++) mid = mid.map((p, i) => !closed && (i === 0 || i === m - 1) ? p : p.clone().multiplyScalar(2).add(mid[(i + 1) % m]).add(mid[(i + m - 1) % m]).multiplyScalar(0.25))
  const pos: number[] = [], nor: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = [], T = new THREE.Vector3(), O = new THREE.Vector3(), B = new THREE.Vector3(), q = new THREE.Vector3()
  for (let i = 0; i < m; i++) {
    T.subVectors(mid[closed ? (i + 1) % m : Math.min(m - 1, i + 1)], mid[closed ? (i + m - 1) % m : Math.max(0, i - 1)]).normalize()
    O.set(N.getX(path[i]), N.getY(path[i]), N.getZ(path[i])); O.addScaledVector(T, -O.dot(T)).normalize(); B.crossVectors(T, O)
    const end = closed ? 1 : smooth(clamp(Math.min(i, m - 1 - i) / 3))
    for (let k = 0; k < S; k++) {
      const a = (k / S) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
      q.copy(O).multiplyScalar(c).addScaledVector(B, s)
      nor.push(q.x, q.y, q.z)
      q.copy(mid[i]).addScaledVector(O, c * thick * 0.8 * end - thick * 0.1).addScaledVector(B, s * thick * 1.5 * end)
      pos.push(q.x, q.y, q.z)
      for (let j = 0; j < 4; j++) { si.push(SI.getComponent(path[i], j)); sw.push(SW.getComponent(path[i], j)) }
      if (i < m - 1 || closed) { const e = ((i + 1) % m) * S, o = i * S, k2 = (k + 1) % S; idx.push(o + k, o + k2, e + k, o + k2, e + k2, e + k) }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4))
  g.setIndex(idx)
  return g
}
