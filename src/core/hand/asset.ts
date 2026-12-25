// On-disk hand: one JSON header followed by tightly packed quantised arrays, deflated.
// tools/hand/pack.ts writes it. Always stored as a right hand; the left is mirrored here.
import * as THREE from 'three/webgpu'
import type { Finger, Side } from './types'
import { file } from '../files.ts'

export type JointKind = 'fixed' | 'meta' | 'knuckle' | 'hinge' | 'thumb' | 'tip' | 'half' | 'arm'
export interface JointSpec {
  name: string
  parent: number
  kind: JointKind
  finger?: Finger
  /** hinge number along the finger: 1 = proximal .. 3 = distal */
  i?: number
  /** for half joints, the joint whose bend they share */
  of?: number
  up?: number
  p: number[]
  /** bind orientation in root space */
  q: number[]
  /** what is left of the local bind rotation once flexion is taken out */
  trim?: number[]
  /** for knuckles, root-space orientation of a dead straight finger; it carries the finger's own roll */
  base?: number[]
}
/** contact pad: surface point, outward normal, and the radius of the fingertip ball it belongs to */
export interface PadSpec { joint: number; p: number[]; n: number[]; r: number }
export interface CapsuleSpec { joint: number; to: number; finger: string; a: number[]; b: number[]; r: number }
export interface MorphSpec { name: string; count: number; range: number }
export interface Header {
  version: number
  verts: number
  tris: number
  box: number[]
  arrays: { name: string; type: 'i16' | 'u16' | 'u32' | 'u8' | 'i8' | 'f32'; size: number; at: number; len: number }[]
  groups: { name: string; start: number; count: number }[]
  joints: JointSpec[]
  pads: Record<string, PadSpec>
  capsules: CapsuleSpec[]
  morphs: MorphSpec[]
  extra?: { drives?: { name: string; slot: number; from: number; to: number }[] }
}
export interface Asset {
  header: Header
  geometry: THREE.BufferGeometry
  joints: JointSpec[]
  pads: Record<string, PadSpec>
  capsules: CapsuleSpec[]
  /** which angle brings in which corrective shape */
  drives: { name: string; slot: number; from: number; to: number }[]
  arrays: Record<string, ArrayLike<number>>
}

const types = { i16: Int16Array, u16: Uint16Array, u32: Uint32Array, u8: Uint8Array, i8: Int8Array, f32: Float32Array }
const cache = new Map<string, Promise<Asset>>()

async function fetchRaw(url: string) {
  const res = await fetch(file(url))
  if (!res.ok) throw new Error(`hand asset ${res.status}`)
  const stream = res.body!.pipeThrough(new DecompressionStream('deflate-raw'))
  return new Response(stream).arrayBuffer()
}

let raw: Promise<ArrayBuffer> | null = null
export function loadAsset(side: Side): Promise<Asset> {
  let a = cache.get(side)
  if (!a) {
    raw ??= fetchRaw('/lib/hand/hand.bin')
    cache.set(side, (a = raw.then((b) => decode(b, side))))
  }
  return a
}

const mirrorP = (p: number[]) => [-p[0], p[1], p[2]]
const mirrorQ = (q: number[]) => [q[0], -q[1], -q[2], q[3]]

export function decode(buf: ArrayBuffer, side: Side): Asset {
  const n = new DataView(buf).getUint32(0, true)
  const header: Header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)))
  const base = Math.ceil((4 + n) / 4) * 4
  const arrays: Record<string, any> = {}
  for (const a of header.arrays) arrays[a.name] = new types[a.type](buf, base + a.at, a.len)

  const left = side === 'left', sx = left ? -1 : 1
  const g = new THREE.BufferGeometry(), N = header.verts, box = header.box
  const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), tan = arrays.tangent ? new Float32Array(N * 4) : null
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 3; k++) {
      const s = k === 0 ? sx : 1
      pos[i * 3 + k] = s * (box[k] + (arrays.position[i * 3 + k] / 65535) * (box[k + 3] - box[k]))
      nor[i * 3 + k] = (s * arrays.normal[i * 3 + k]) / 32767
      if (tan) tan[i * 4 + k] = (s * arrays.tangent[i * 4 + k]) / 127
    }
    if (tan) tan[i * 4 + 3] = sx * Math.sign(arrays.tangent[i * 4 + 3])
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  if (tan) g.setAttribute('tangent', new THREE.BufferAttribute(tan, 4))
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(arrays.uv, (v: number) => v / 65535), 2))
  if (arrays.flesh) g.setAttribute('flesh', new THREE.BufferAttribute(Float32Array.from(arrays.flesh, (v: number) => v / 255), 2))
  g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint8Array.from(arrays.skinIndex), 4))
  g.setAttribute('skinWeight', new THREE.BufferAttribute(Float32Array.from(arrays.skinWeight, (v: number) => v / 255), 4))
  const index = arrays.index.slice()
  if (left) for (let i = 0; i < index.length; i += 3) { const t = index[i]; index[i] = index[i + 1]; index[i + 1] = t }
  g.setIndex(new THREE.BufferAttribute(index, 1))
  header.groups.forEach((s, i) => g.addGroup(s.start, s.count, i))

  if (header.morphs.length) {
    const mp: THREE.BufferAttribute[] = [], mn: THREE.BufferAttribute[] = []
    let at = 0
    for (const m of header.morphs) {
      const p = new Float32Array(N * 3), q = new Float32Array(N * 3)
      for (let j = 0; j < m.count; j++, at++) {
        const v = arrays.morphIndex[at]
        for (let k = 0; k < 3; k++) {
          const s = k === 0 ? sx : 1
          p[v * 3 + k] = (s * arrays.morphPosition[at * 3 + k] / 32767) * m.range
          q[v * 3 + k] = (s * arrays.morphNormal[at * 3 + k]) / 63
        }
      }
      mp.push(new THREE.BufferAttribute(p, 3)); mn.push(new THREE.BufferAttribute(q, 3))
    }
    g.morphAttributes.position = mp; g.morphAttributes.normal = mn
    g.morphTargetsRelative = true
  }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0.05), 0.6)
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.3, -0.3, -0.3), new THREE.Vector3(0.3, 0.3, 0.6))

  const joints = !left ? header.joints : header.joints.map((j) => ({
    ...j, p: mirrorP(j.p), q: mirrorQ(j.q), trim: j.trim && mirrorQ(j.trim), base: j.base && mirrorQ(j.base),
  }))
  const pads = Object.fromEntries(Object.entries(header.pads).map(([k, v]) => [k, left ? { ...v, p: mirrorP(v.p), n: mirrorP(v.n) } : v]))
  const capsules = header.capsules.map((c) => (left ? { ...c, a: mirrorP(c.a), b: mirrorP(c.b) } : c))
  return { header, geometry: g, joints, pads, capsules, drives: header.extra?.drives ?? [], arrays }
}
