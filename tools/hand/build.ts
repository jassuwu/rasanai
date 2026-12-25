// bun tools/hand/build.ts            sculpt -> public/lib/hand/hand.bin
import { mkdirSync, writeFileSync } from 'node:fs'
import { MALE, anatomy, maleArm, section } from './anatomy.ts'
import { capsules, pads } from './colliders.ts'
import { cut, layout, simplify } from './geometry.ts'
import { type Q4, type V3, add, clamp, mul, norm, qinv, qrot, smooth, sub } from './math.ts'
import { pack } from './pack.ts'
import { addHalves, buildJoints, jointName, restAngles } from './rigging.ts'
import { blur, curvature, gather, spread, thickness } from './flesh.ts'
import { nailFold, nailPlate, tuck } from './nails.ts'
import { correctives } from './correct.ts'
import { DOF, slot } from '../../src/core/hand/poses.ts'
import { laplacian } from './surface.ts'
import { stage } from './stage.ts'
import { type Bone, finish, heat } from './weights.ts'
import { FINGERS } from '../../src/core/hand/types.ts'

const FAR = 0.33, TRIS = 46000
const sculpt = maleArm(3)
const mesh = [FAR, TRIS, 'v1']
const { m, nor } = await stage('mesh', mesh, () => { const c = cut(sculpt, FAR); layout(c); return simplify(c, TRIS, 0.02) })


// --- skeleton
const body = await stage('body', [MALE, 'v2'], () => anatomy(sculpt, MALE.seeds, MALE.meta, MALE.dorsal))
const elbow = section(sculpt, [0, 0.01, 0.2], [0, 0, 1], 0.09)!.c
const near = section(sculpt, [0, 0, 0.03], [0, 0, 1], 0.06)!.c
const armDir = norm(sub(elbow, near))
const joints = buildJoints({ ...body, arm: armDir })
const J = (n: string) => joints.findIndex((j) => j.name === n)
const hinges: [string, string?][] = [['forearm', 'wrist']]
for (const f of FINGERS) for (let i = f === 'thumb' ? 0 : 1; i < (f === 'thumb' ? 3 : 4); i++) hinges.push([jointName(f, i)])
addHalves(joints, hinges)
console.log(restAngles(joints))


// --- weights
const P = (n: string) => joints[J(n)].p as V3
const bones: Bone[] = [{ joint: J('forearm'), a: add([0, 0, 0], mul(armDir, 0.016)), b: mul(armDir, 0.34) }]
for (const f of FINGERS) for (let i = 0; i < (f === 'thumb' ? 3 : 4); i++) bones.push({ joint: J(jointName(f, i)), a: P(jointName(f, i)), b: P(jointName(f, i + 1)) })
for (const f of FINGERS.slice(1)) bones.push({ joint: J('wrist'), a: [P(jointName(f, 0))[0] * 0.8, 0, -0.012], b: P(jointName(f, 0)) })
const lap = await stage('laplacian', mesh, () => laplacian(m))
const warm = await stage('heat', [mesh, bones], () => heat(lap, bones, m.points))
const skin = finish(m, joints, warm)


// fingertips are stiff: past the last crease everything rides on the last bone, or nails would swim in their beds
for (let i = 0; i < m.weld.length; i++) {
  let d = -1, best = 0
  for (let k = 0; k < 4; k++) { const j = joints[skin.skinIndex[i * 4 + k]], own = j.kind === 'half' ? joints[j.of!] : j; if (skin.skinWeight[i * 4 + k] > best && own.kind === 'hinge' && own.i === (own.finger === 'thumb' ? 2 : 3)) { best = skin.skinWeight[i * 4 + k]; d = joints.indexOf(own) } }
  if (d < 0) continue
  const z = -qrot(qinv(joints[d].q as Q4), sub([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], joints[d].p as V3))[2]
  const t = smooth(0.0035, 0.0095, z); if (t <= 0) continue
  let have = false
  for (let k = 0; k < 4; k++) { const own = skin.skinIndex[i * 4 + k] === d; skin.skinWeight[i * 4 + k] = skin.skinWeight[i * 4 + k] * (1 - t) + (own ? t : 0); have ||= own }
  if (!have) { let lo = 0; for (let k = 1; k < 4; k++) if (skin.skinWeight[i * 4 + k] < skin.skinWeight[i * 4 + lo]) lo = k; skin.skinIndex[i * 4 + lo] = d; skin.skinWeight[i * 4 + lo] = 1; let w = 0; for (let k = 0; k < 4; k++) w += skin.skinWeight[i * 4 + k]; for (let k = 0; k < 4; k++) skin.skinWeight[i * 4 + k] /= w }
}

const raw = await stage('thickness', mesh, () => thickness(m, nor))
const thick = spread(m, blur(lap, gather(m, raw), 6)), curv = spread(m, blur(lap, curvature(m, lap, nor), 10))


// --- join the nail plates on
const V = m.weld.length, plates = FINGERS.map((f) => nailPlate(sculpt, joints, f)), folds = plates.map((p) => nailFold(p, { pos: m.pos, nor, uv: m.uv, tri: m.tri }))
const sharp = Float64Array.from(m.pos); for (const p of plates) tuck(p, sharp)
const total = V + [...folds, ...plates].reduce((n, p) => n + p.pos.length / 3, 0)
const all = { position: new Float32Array(total * 3), normal: new Float32Array(total * 3), uv: new Float32Array(total * 2), skinIndex: new Uint8Array(total * 4), skinWeight: new Float32Array(total * 4), flesh: new Float32Array(total * 2) }
all.position.set(sharp); all.normal.set(nor); all.uv.set(m.uv); all.skinIndex.set(skin.skinIndex); all.skinWeight.set(skin.skinWeight)
for (let i = 0; i < V; i++) { all.flesh[i * 2] = clamp(thick[i] / 0.03); all.flesh[i * 2 + 1] = clamp(0.5 + curv[i] / 500) }
const nailTri: number[] = [], skinTri = Array.from(m.tri); let o = V
const join = (p: { pos: number[]; nor: number[]; uv: number[]; tri: number[] }, joint: number, flesh: [number, number], into: number[]) => {
  all.position.set(p.pos, o * 3); all.normal.set(p.nor, o * 3); all.uv.set(p.uv, o * 2)
  for (let i = 0; i < p.pos.length / 3; i++) { all.skinIndex[(o + i) * 4] = joint; all.skinWeight[(o + i) * 4] = 1; all.flesh.set(flesh, (o + i) * 2) }
  for (const t of p.tri) into.push(t + o)
  o += p.pos.length / 3
}
folds.forEach((f, i) => join(f, plates[i].joint, [0.22, 0.62], skinTri))
for (const p of plates) join(p, p.joint, [FINGERS.indexOf(p.finger) / 4, 0.62], nailTri)

const ra = restAngles(joints), bind = new Float32Array(DOF)
bind.set([...ra.thumb, ra[jointName('thumb', 1)][0], ra[jointName('thumb', 2)][0]])
for (const f of FINGERS.slice(1) as ('index')[]) bind.set([ra[jointName(f, 1)][0], ra[jointName(f, 2)][0], ra[jointName(f, 3)][0], ra[jointName(f, 1)][1]], slot[f])
const fix = await stage('correct', [mesh, bones, await Bun.file(new URL('./correct.ts', import.meta.url)).text()], () => correctives(m, lap, nor, joints, skin, bind))
const wide = (a: Float32Array) => { const b = new Float32Array(total * 3); b.set(a); return b }

const owner = (i: number) => { let b = 0; for (let k = 1; k < 4; k++) if (skin.skinWeight[i * 4 + k] > skin.skinWeight[i * 4 + b]) b = k; const x = skin.skinIndex[i * 4 + b]; return joints[x].kind === 'half' ? joints[x].of! : x }
const s = { position: Float32Array.from(m.pos), normal: Float32Array.from(nor), owner }
const out = pack({ ...all, groups: [{ name: 'skin', index: skinTri }, { name: 'nails', index: nailTri }], joints, pads: pads(joints, s), capsules: capsules(joints, s), morphs: fix.shapes.map((x) => ({ name: x.name, position: wide(x.position), normal: wide(x.normal) })), // the sculpt already has its cords up, so lift only adds what a stretched hand adds
  extra: { drives: fix.drives.map((d) => (d.name.endsWith('.lift') ? { ...d, from: 28, to: -8 } : d)) } })
const dir = new URL('../../public/lib/hand/', import.meta.url).pathname
mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}hand.bin`, out)
console.log(fix.drives.map((d) => `${d.name} ${d.from.toFixed(0)}`).join(', '))
console.log(`hand.bin ${(out.length / 1024).toFixed(0)} kB, ${total} verts, ${(skinTri.length + nailTri.length) / 3} tris, ${joints.length} joints`)
