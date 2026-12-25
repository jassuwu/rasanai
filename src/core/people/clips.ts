import * as THREE from 'three/webgpu'
import type { CLIPS } from './clips.gen.ts'

export type ClipName = (typeof CLIPS)[number]

/** Nodes the clips drive besides bones: hips and ankles in leg lengths, turned into metres by the person. */
export const ANCHORS = ['atHips', 'atFootL', 'atFootR'] as const

interface Head { id: ClipName; dur: number; n: number; m: number; at: number; loop: boolean }

let library: Promise<Map<ClipName, THREE.AnimationClip>> | null = null
export function clips(base: string) {
  library ??= load(`${base}lib/people/clips.bin`).catch((e) => { library = null; throw e })
  return library
}

async function load(url: string) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`@core/people: ${url} is missing (${r.status})`)
  let bytes = new Uint8Array(await r.arrayBuffer())
  // some hosts unpack gzip on the way, some do not
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  const len = new DataView(bytes.buffer).getUint32(0, true)
  const { body, fingers, clips } = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + len))) as { body: string[]; fingers: string[]; clips: Head[] }
  const data = new Int16Array(bytes.buffer, 4 + len)
  const out = new Map<ClipName, THREE.AnimationClip>()
  for (const h of clips) {
    let o = h.at
    const read = (count: number, stride: number, scale: number) => {
      const a = new Float32Array(count * stride)
      for (let j = 0; j < stride; j++) { let v = 0; for (let i = 0; i < count; i++) { v = ((v + data[o++]) << 16) >> 16; a[i * stride + j] = v / scale } }
      return a
    }
    // the file rounds, a rotation has to have length one
    const turns = (count: number) => {
      const a = read(count, 4, 16383)
      for (let i = 0; i < a.length; i += 4) { const l = Math.hypot(a[i], a[i + 1], a[i + 2], a[i + 3]); for (let j = 0; j < 4; j++) a[i + j] /= l }
      return a
    }
    const times = (n: number) => Float32Array.from({ length: n }, (_, i) => (i / (n - 1)) * h.dur)
    const t = times(h.n), f = times(h.m)
    const at = read(h.n, 9, 8192)
    const tracks: THREE.KeyframeTrack[] = ANCHORS.map((name, k) => {
      const v = new Float32Array(h.n * 3)
      for (let i = 0; i < h.n; i++) for (let j = 0; j < 3; j++) v[i * 3 + j] = at[i * 9 + k * 3 + j]
      return new THREE.VectorKeyframeTrack(`${name}.position`, t as any, v as any)
    })
    for (const b of body) tracks.push(new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, t as any, turns(h.n) as any))
    for (const b of fingers) tracks.push(new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, f as any, turns(h.m) as any))
    out.set(h.id, new THREE.AnimationClip(h.id, h.dur, tracks))
  }
  return out
}
