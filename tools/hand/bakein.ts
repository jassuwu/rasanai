// Writes everything the C baker needs: the full sculpt with atlas uvs, curvature and thickness, and the finger frames.
import { mkdirSync, writeFileSync } from 'node:fs'
import { MALE, anatomy, maleArm } from './anatomy.ts'
import { curvature, blur, gather, spread } from './flesh.ts'
import { cut, layout } from './geometry.ts'
import { buildJoints, jointName } from './rigging.ts'
import { stage } from './stage.ts'
import { laplacian, normals, weldOf, type Mesh } from './surface.ts'
import { FINGERS } from '../../src/core/hand/types.ts'

const sculpt = maleArm(3)
const r = await stage('bakemesh', [0.33, 'v2'], () => {
  const c = cut(sculpt, 0.33), l = layout(c), m: Mesh = { pos: Float64Array.from(c.pos), uv: Float64Array.from(c.uv), tri: Uint32Array.from(c.tri), ...weldOf(c.pos) }
  const nor = normals(m), lap = laplacian(m), k = curvature(m, lap, nor)
  // three scales: folds, knuckles, whole forms
  const fine = blur(lap, k, 3), mid = blur(lap, fine, 25), broad = blur(lap, mid, 120)
  const isl = { back: 0, palm: 1, wrist: 2, arm: 3 }
  return { m, nor, fine: spread(m, fine), mid: spread(m, mid), broad: spread(m, broad), of: l.of.map((n) => isl[n]) }
})
const body = await stage('body', [MALE, 'v2'], () => anatomy(sculpt, MALE.seeds, MALE.meta, MALE.dorsal))
const joints = buildJoints(body), n = r.m.weld.length
const V = new Float32Array(n * 12)
for (let i = 0; i < n; i++) V.set([r.m.pos[i * 3], r.m.pos[i * 3 + 1], r.m.pos[i * 3 + 2], r.nor[i * 3], r.nor[i * 3 + 1], r.nor[i * 3 + 2], r.m.uv[i * 2], r.m.uv[i * 2 + 1], r.fine[i], r.mid[i], r.broad[i], r.of[i]], i * 12)
const F = new Float32Array(5 * 5 * 7)
FINGERS.forEach((f, k) => { for (let i = 0; i < 5; i++) { const j = joints.find((x) => x.name === jointName(f, i)); if (j) F.set([...j.p, ...j.q], (k * 5 + i) * 7) } })
mkdirSync('/private/tmp/hand-cache', { recursive: true })
const out = new Uint8Array(8 + V.byteLength + r.m.tri.byteLength + F.byteLength)
new Uint32Array(out.buffer, 0, 2).set([n, r.m.tri.length / 3])
out.set(new Uint8Array(V.buffer), 8); out.set(new Uint8Array(r.m.tri.buffer, r.m.tri.byteOffset, r.m.tri.byteLength), 8 + V.byteLength); out.set(new Uint8Array(F.buffer), 8 + V.byteLength + r.m.tri.byteLength)
writeFileSync('/private/tmp/hand-cache/bake.in', out)
console.log('bake.in', n, 'verts')
