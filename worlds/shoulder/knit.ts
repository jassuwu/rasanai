import * as THREE from 'three/webgpu'
import { Fn, abs, attribute, float, fract, max, mix, mx_noise_float, normalView, positionGeometry, positionViewDirection, smoothstep, tangentView, bitangentView, uv, vec2 } from 'three/tsl'
import { random } from '@core/feel'
import { family, its } from './family.ts'

/** Chunky wool. uv is counted in stitches: u along the knitting, v across it. */
export function wool(colour: [number, number, number], o: { rib?: number; fuzz?: number; deep?: number } = {}) {
  const m = new THREE.MeshPhysicalNodeMaterial({ name: 'wool', side: THREE.DoubleSide, roughness: 0.92, sheen: 0.8, sheenRoughness: 0.45, sheenColor: new THREE.Color(...colour).multiplyScalar(1.6) })
  const own = { rib: o.rib ?? 2, paint: new THREE.Vector3(...colour), deep: o.deep ?? 1, fuzz: o.fuzz ?? 0.7 }
  return family('wool', m, own, () => {
    const rib = its('rib', own.rib), paint = its('paint', own.paint), deep = its('deep', own.deep)
    // One stitch is two fat strands leaning into a V.
    const height: any = Fn(([p]: any) => {
      const x = fract(p.y).sub(0.5), y = p.x.add(abs(x).mul(1.25))
      const strand = abs(fract(y).sub(0.5)).mul(2)
      const ply = p.x.mul(5).add(p.y.mul(9)).sin().mul(0.05)
      const body = float(1).sub(strand.mul(strand)).max(0).sqrt()
      const gap = smoothstep(0.5, 0.36, abs(x)).mul(smoothstep(0.0, 0.06, abs(x)).mul(0.5).add(0.5))
      const furrow = p.y.div(rib.mul(2)).fract().sub(0.5).abs().mul(4).sub(1).clamp(-1, 1)
      return body.mul(gap).add(ply).mul(furrow.mul(0.2).add(0.8))
    }) as any
    const p: any = uv(), e = 0.09, T: any = tangentView, B: any = bitangentView
    const h0 = height(p).toVar(), hx = height(p.add(vec2(e, 0))), hy = height(p.add(vec2(0, e)))
    const normalNode = normalView.sub(T.mul(hx.sub(h0).div(e)).add(B.mul(hy.sub(h0).div(e))).mul(deep.mul(0.24))).normalize()
    const lint = mx_noise_float(positionGeometry.mul(1100)).mul(0.5).add(0.5)
    const blotch = mx_noise_float(positionGeometry.mul(26)).mul(0.14).add(1)
    const rim = float(1).sub(abs(normalView.dot(positionViewDirection))).clamp().pow(2.2).mul(its('fuzz', own.fuzz))
    const colorNode = paint.mul(mix(mix(float(1), float(0.52), deep), float(1.08), smoothstep(0.0, 0.8, h0))).mul(blotch).mul(lint.mul(0.45).add(0.78)).mul(rim.add(1))
    return { normalNode, colorNode, aoNode: max(smoothstep(-0.1, 0.5, h0), mix(float(1), float(0.6), deep)) }
  })
}

/** A strip of knitting carried along a path: thick, folded once, never quite round. */
export function strip(o: { path: THREE.Vector3[]; out: (t: number, p: THREE.Vector3) => THREE.Vector3; wide: (t: number) => number; thick: (t: number) => number; stitch?: number; seg?: number; round?: number; seed?: number; closed?: boolean; rolls?: number }) {
  const curve = new THREE.CatmullRomCurve3(o.path, false, 'centripetal')
  const seg = o.seg ?? 260, round = o.round ?? 56, stitch = o.stitch ?? 0.0085
  const len = curve.getLength(), r = random(o.seed ?? 5)
  const pos: number[] = [], uvs: number[] = [], idx: number[] = []
  const p = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), q = new THREE.Vector3()
  const phase = r() * 9
  for (let i = 0; i <= seg; i++) {
    const t = i / seg
    curve.getPointAt(t, p); curve.getTangentAt(t, T)
    N.copy(o.out(t, p)).addScaledVector(T, -N.dot(T)).normalize()
    B.crossVectors(T, N).normalize()
    const w = o.wide(t), h = o.thick(t)
    const end = Math.min(1, Math.min(t, 1 - t) * seg / 5)
    const around = Math.max(8, Math.round(((w + h) * 2.4) / stitch))
    for (let j = 0; j <= round; j++) {
      const a = (j / round) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
      // squarish section, with long soft folds that wander as the scarf turns
      const k = 1 / Math.pow(Math.abs(c) ** 2.6 + Math.abs(s) ** 2.6, 1 / 2.6)
      const fold = 1 + 0.2 * Math.sin(a * 3 + phase + t * 15) * Math.sin(t * 23 + phase) + 0.11 * Math.sin(a * 5 - t * 31 + phase * 2)
      const rib = 1 + 0.035 * Math.cos((j / round) * around * Math.PI / 2)
      const x = c * k * w * fold * rib * (0.35 + 0.65 * Math.sqrt(end)), y = s * k * h * fold * rib * (0.2 + 0.8 * Math.sqrt(end))
      // Soft wool does not stand up like a wall: it slumps into two or three rolls that run round with it and lose themselves.
      const at = c * 2.7 + Math.sin(t * 9 + phase) * 0.8 + t * 3, roll = o.rolls ? o.rolls * (Math.sin(at * 1.9) + 0.45 * Math.sin(at * 3.3 + t * 21)) * Math.max(0.15, s) * (0.7 + 0.3 * Math.sin(t * 17)) * Math.sqrt(end) : 0
      q.copy(p).addScaledVector(B, x).addScaledVector(N, y + roll)
      pos.push(q.x, q.y, q.z)
      uvs.push((t * len) / stitch, (j / round) * around)
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < round; j++) { const a = i * (round + 1) + j, b = a + round + 1; idx.push(a, a + 1, b, b, a + 1, b + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  // the seam where the section closes
  const n = g.getAttribute('normal') as THREE.BufferAttribute
  for (let i = 0; i <= seg; i++) {
    const a = i * (round + 1), b = a + round
    q.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize()
    n.setXYZ(a, q.x, q.y, q.z); n.setXYZ(b, q.x, q.y, q.z)
  }
  g.computeTangents()
  return g
}

/** The halo every worn wool thing has: short loose fibres standing off the surface, no two going the same way. */
export function fluff(g: THREE.BufferGeometry, colour: [number, number, number], o: { count: number; length?: number; seed?: number; width?: number }) {
  const r = random(o.seed ?? 21), P = g.getAttribute('position'), N = g.getAttribute('normal'), ix = g.index!, tris = ix.count / 3
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), s = new THREE.Vector3(), p = new THREE.Vector3(), d = new THREE.Vector3(), nn = new THREE.Vector3()
  // even over the surface, not over the triangles
  const sum = new Float32Array(tris)
  let total = 0
  for (let i = 0; i < tris; i++) { a.fromBufferAttribute(P, ix.getX(i * 3)); b.fromBufferAttribute(P, ix.getX(i * 3 + 1)).sub(a); c.fromBufferAttribute(P, ix.getX(i * 3 + 2)).sub(a); total += b.cross(c).length(); sum[i] = total }
  const K = 5, pos = new Float32Array(o.count * K * 2 * 3), nor = new Float32Array(pos.length), tone = new Float32Array(o.count * K * 2), idx: number[] = [], len = o.length ?? 0.006, wide = o.width ?? 0.00017
  for (let i = 0; i < o.count; i++) {
    const want = r() * total
    let lo = 0, hi = tris - 1
    while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < want) lo = m + 1; else hi = m }
    let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v }
    const [A, B, C] = [0, 1, 2].map((k) => ix.getX(lo * 3 + k))
    p.fromBufferAttribute(P, A).multiplyScalar(1 - u - v).addScaledVector(a.fromBufferAttribute(P, B), u).addScaledVector(a.fromBufferAttribute(P, C), v)
    n.fromBufferAttribute(N, A).multiplyScalar(1 - u - v).addScaledVector(a.fromBufferAttribute(N, B), u).addScaledVector(a.fromBufferAttribute(N, C), v).normalize()
    t.set(r() - 0.5, r() - 0.5, r() - 0.5); t.addScaledVector(n, -t.dot(n)).normalize()
    d.copy(n).multiplyScalar(0.35 + r() * 0.8).addScaledVector(t, 1).normalize()
    const L = len * (0.35 + r() * r() * 1.5), turn = (r() - 0.5) * 2.6, k0 = i * K * 2, shade = 0.7 + r() * 0.75
    s.crossVectors(d, n).normalize()
    for (let k = 0; k < K; k++) {
      const w = wide * (1 - (k / (K - 1)) * 0.7)
      nn.copy(n).addScaledVector(d, 0.2).normalize()
      for (const e of [-1, 1]) { const j = (k0 + k * 2 + (e > 0 ? 1 : 0)); pos.set([p.x + s.x * w * e, p.y + s.y * w * e, p.z + s.z * w * e], j * 3); nor.set([nn.x, nn.y, nn.z], j * 3); tone[j] = shade }
      p.addScaledVector(d, L / (K - 1))
      d.addScaledVector(n, -0.24).addScaledVector(s, turn / K).normalize()
      if (k < K - 1) idx.push(k0 + k * 2, k0 + k * 2 + 1, k0 + k * 2 + 2, k0 + k * 2 + 1, k0 + k * 2 + 3, k0 + k * 2 + 2)
    }
  }
  const h = new THREE.BufferGeometry()
  h.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  h.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  h.setAttribute('tone', new THREE.BufferAttribute(tone, 1))
  h.setIndex(idx)
  const paint = new THREE.Vector3(...colour)
  const m = family('fluff', new THREE.MeshPhysicalNodeMaterial({ name: 'fluff', side: THREE.DoubleSide, roughness: 0.9 }), { paint }, () => ({ colorNode: its('paint', paint).mul(attribute('tone', 'float')).mul(1.35) }))
  const mesh = new THREE.Mesh(h, m)
  mesh.receiveShadow = true
  return mesh
}
