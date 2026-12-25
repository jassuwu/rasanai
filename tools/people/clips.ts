// Rocketbox motions -> public/lib/people/clips.bin: one gzipped file every person shares.
// Layout: u32 json length, json, then int16 deltas. Lengths are in leg units, so one clip fits every body.
//   bun tools/people/clips.ts
import { gzipSync } from 'node:zlib'
import { join, resolve } from 'node:path'
import { THREE, readFbx } from './fbx.ts'
import { CACHE } from './fetch.ts'
import { motions, type Motion } from './motions.ts'
import { CLIP_BONES } from './rig.ts'

const OUT = resolve(import.meta.dirname, '../../public/lib/people/clips.bin')
const ANKLE = 0.1
const BODY = CLIP_BONES.filter(([, n]) => !/\d[LR]$/.test(n))
const FINGERS = CLIP_BONES.filter(([, n]) => /\d[LR]$/.test(n))

interface Head { id: string; dur: number; n: number; m: number; at: number; loop: boolean }
const heads: Head[] = []
const data: Int16Array[] = []
let at = 0
const report: string[] = []

async function convert(m: Motion) {
  const g = await readFbx(join(CACHE, 'clips', `${m.file}.fbx`))
  const find = (n: string) => g.getObjectByName(n) as THREE.Object3D
  const clip = g.animations[0]
  const mixer = new THREE.AnimationMixer(g)
  mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play()
  const from = m.cut?.[0] ?? 0, to = Math.min(m.cut?.[1] ?? Infinity, clip.duration)
  const dur = to - from
  const fps = m.fps ?? 15
  const n = Math.max(2, Math.round(dur * fps)) + 1
  const k = Math.max(2, Math.round(dur * (m.fps ? 10 : 6))) + 1
  const body = BODY.map(([b]) => find(b)), fingers = FINGERS.map(([b]) => find(b))
  if ([...body, ...fingers].some((b) => !b)) throw new Error(`${m.id}: bone missing`)
  const leg = (find('Bip01_L_Calf').position.length() + find('Bip01_L_Foot').position.length()) / 100 + ANKLE

  const quats = (bones: THREE.Object3D[], count: number) => {
    const q = bones.map(() => new Float32Array(count * 4))
    const p = new Float32Array(count * 9) // hips, left ankle, right ankle
    const v = new THREE.Vector3(), last = new THREE.Quaternion(), now = new THREE.Quaternion()
    for (let i = 0; i < count; i++) {
      mixer.setTime(Math.min(from + (i / (count - 1)) * dur, clip.duration - 1e-4))
      g.updateMatrixWorld(true)
      bones.forEach((b, j) => { now.copy(b.quaternion); if (i) { last.fromArray(q[j], i * 4 - 4); if (last.dot(now) < 0) now.set(-now.x, -now.y, -now.z, -now.w) } now.toArray(q[j], i * 4) })
      ;['Bip01', 'Bip01_L_Foot', 'Bip01_R_Foot'].forEach((b, j) => find(b).getWorldPosition(v).multiplyScalar(0.01 / leg).toArray(p, i * 9 + j * 3))
    }
    return { q, p }
  }
  const B = quats(body, n), F = quats(fingers, k)

  // in place: take out any travel, then stand on the origin: the feet do, or whoever sits puts their hips over it
  let height = 0
  for (let i = 0; i < n; i++) height += B.p[i * 9 + 1] / n
  const sits = height < 0.78
  for (const ax of [0, 2]) {
    const drift = B.p[(n - 1) * 9 + ax] - B.p[ax]
    if (Math.abs(drift) > 0.15) for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) B.p[i * 9 + j * 3 + ax] -= (drift * i) / (n - 1)
    let c = 0
    for (let i = 0; i < n; i++) c += (sits ? B.p[i * 9 + ax] : (B.p[i * 9 + 3 + ax] + B.p[i * 9 + 6 + ax]) / 2) / n
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) B.p[i * 9 + j * 3 + ax] -= c
  }
  // the last moments lean towards the first frame, so the seam is a rest and not a jump
  let gap = 0
  if (m.loop) {
    const close = (a: Float32Array, s: number, count: number, quat: boolean) => {
      const span = Math.min(count - 1, Math.ceil((Math.min(1.2, dur * 0.35) / dur) * (count - 1)))
      const e = new THREE.Quaternion(), f = new THREE.Quaternion(), x = new THREE.Quaternion(), I = new THREE.Quaternion()
      if (quat) {
        e.fromArray(a, (count - 1) * 4).invert(); f.fromArray(a, 0); e.multiply(f); if (e.w < 0) e.set(-e.x, -e.y, -e.z, -e.w)
        gap = Math.max(gap, 2 * Math.acos(Math.min(1, e.w)))
        for (let i = count - 1 - span; i < count; i++) { const t = (i - (count - 1 - span)) / span, w = t * t * (3 - 2 * t); x.fromArray(a, i * 4).multiply(f.copy(I).slerp(e, w)).toArray(a, i * 4) }
      } else for (let j = 0; j < s; j++) {
        const d = a[j] - a[(count - 1) * s + j]
        for (let i = count - 1 - span; i < count; i++) { const t = (i - (count - 1 - span)) / span; a[i * s + j] += d * t * t * (3 - 2 * t) }
      }
    }
    B.q.forEach((a) => close(a, 4, n, true)); F.q.forEach((a) => close(a, 4, k, true)); close(B.p, 9, n, false)
  }
  const size = n * 9 + n * 4 * body.length + k * 4 * fingers.length
  const out = new Int16Array(size)
  let o = 0
  const put = (a: Float32Array, stride: number, scale: number) => { for (let j = 0; j < stride; j++) { let last = 0; for (let i = j; i < a.length; i += stride) { const v = Math.round(a[i] * scale); out[o++] = v - last; last = v } } }
  put(B.p, 9, 8192)
  B.q.forEach((a) => put(a, 4, 16383)); F.q.forEach((a) => put(a, 4, 16383))
  heads.push({ id: m.id, dur: +dur.toFixed(3), n, m: k, at, loop: !!m.loop })
  data.push(out)
  at += size
  const hips = Array.from({ length: n }, (_, i) => B.p[i * 9 + 1])
  report.push(`${m.id.padEnd(13)} ${sits ? 'sits ' : ''}${dur.toFixed(1)}s  hips ${(Math.min(...hips) * leg).toFixed(2)}..${(Math.max(...hips) * leg).toFixed(2)}  ankle ${(Math.min(...Array.from({ length: n }, (_, i) => Math.min(B.p[i * 9 + 4], B.p[i * 9 + 7]))) * leg).toFixed(3)}  seam ${((gap * 180) / Math.PI).toFixed(0)} deg  leg ${leg.toFixed(3)}`)
}

for (const m of motions) await convert(m)
const json = new TextEncoder().encode(JSON.stringify({ body: BODY.map(([, n]) => n), fingers: FINGERS.map(([, n]) => n), clips: heads }))
const pad = (json.length + 4) % 2
const raw = new Uint8Array(4 + json.length + pad + at * 2)
new DataView(raw.buffer).setUint32(0, json.length + pad, true)
raw.set(json, 4)
if (pad) raw[4 + json.length] = 32
let o = 4 + json.length + pad
for (const d of data) { raw.set(new Uint8Array(d.buffer), o); o += d.byteLength }
const zip = gzipSync(raw, { level: 9 })
await Bun.write(OUT, zip)
await Bun.write(resolve(import.meta.dirname, '../../src/core/people/clips.gen.ts'), `// Generated by tools/people/clips.ts\nexport const CLIPS = [\n${motions.map((m) => `  '${m.id}',`).join('\n')}\n] as const\n`)
console.log(report.join('\n'))
console.log(`${motions.length} clips, ${(raw.length / 1e6).toFixed(2)} MB raw, ${(zip.length / 1e6).toFixed(2)} MB on the wire`)
