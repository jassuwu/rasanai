/** Small builders: crooked planks, instanced copies of borrowed models, leaves. */
import * as THREE from 'three/webgpu'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random } from '@core/feel'
import { leafBytes } from './stamps.ts'
import { picture } from '@core/picture'
import { file } from '@core/files'

/** A box with worn edges whose uvs are in metres, `u` across and `v` along, starting at a chosen place in the texture. */
export function block(w: number, h: number, l: number, o: { bevel?: number; seed?: number; crook?: number; uv?: [number, number, number, number]; segments?: number } = {}) {
  const b = o.bevel ?? 0.004, rnd = random(o.seed ?? 1), segs = o.segments ?? Math.max(1, Math.round(l / 0.12))
  const ring: [number, number, number, number][] = []
  const hw = w / 2, hh = h / 2
  // Eight corners of a chamfered section, each with the outward normal of its face.
  const pts: [number, number][] = [[-hw + b, hh], [hw - b, hh], [hw, hh - b], [hw, -hh + b], [hw - b, -hh], [-hw + b, -hh], [-hw, -hh + b], [-hw, hh - b]]
  for (let i = 0; i < 8; i++) {
    const p = pts[i], q = pts[(i + 1) % 8], nx = -(p[1] - q[1]), ny = p[0] - q[0], n = Math.hypot(nx, ny)
    ring.push([p[0], p[1], nx / n * -1, ny / n * -1], [q[0], q[1], nx / n * -1, ny / n * -1])
  }
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
  const [u0, v0, us, vs] = o.uv ?? [0, 0, 1, 1]
  const crook = o.crook ?? 0, bend = (rnd() - 0.5) * crook, lift = (rnd() - 0.5) * crook, twist = (rnd() - 0.5) * crook * 3
  for (let s = 0; s <= segs; s++) {
    const t = s / segs, z = (t - 0.5) * l, a = (t - 0.5) * twist, ca = Math.cos(a), sa = Math.sin(a)
    const ox = bend * (1 - (2 * t - 1) ** 2), oy = lift * (1 - (2 * t - 1) ** 2), j = crook * 0.12
    let run = 0
    for (let i = 0; i < 16; i++) {
      const [x, y, nx, ny] = ring[i]
      const jx = x + (rnd() - 0.5) * j * 0, jy = y
      pos.push(jx * ca - jy * sa + ox, jx * sa + jy * ca + oy, z)
      nor.push(nx * ca - ny * sa, nx * sa + ny * ca, 0)
      uv.push(u0 + run * us, v0 + z * vs)
      if (i % 2 === 0) run += Math.hypot(ring[i + 1][0] - x, ring[i + 1][1] - y)
    }
  }
  for (let s = 0; s < segs; s++) for (let i = 0; i < 8; i++) {
    const a = s * 16 + i * 2, c = a + 16
    idx.push(a, c, a + 1, a + 1, c, c + 1)
  }
  for (const end of [0, segs]) {
    const k = pos.length / 3, dir = end ? 1 : -1
    for (let i = 0; i < 8; i++) {
      const at = (end * 16 + i * 2) * 3
      pos.push(pos[at], pos[at + 1], pos[at + 2]); nor.push(0, 0, dir); uv.push(u0 + (pos[at] + hw) * us, v0 + (pos[at + 1] + hh) * vs)
    }
    for (let i = 1; i < 7; i++) end ? idx.push(k, k + i + 1, k + i) : idx.push(k, k + i, k + i + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  // Winding follows the normals whichever way the ring ran.
  const P = g.attributes.position, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), M = new THREE.Vector3()
  for (let i = 0; i < idx.length; i += 3) {
    A.fromBufferAttribute(P, idx[i]); B.fromBufferAttribute(P, idx[i + 1]); C.fromBufferAttribute(P, idx[i + 2])
    M.fromBufferAttribute(g.attributes.normal, idx[i])
    if (B.sub(A).cross(C.sub(A)).dot(M) < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t }
  }
  g.setIndex(idx)
  return g
}

/** Pictures of our own, smaller than the library's: these are never seen from close by. */
export async function small(id: string) {
  const one = async (k: string) => { const t = await picture(`/worlds/cement/${id}-${k}.webp`); t.colorSpace = k === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t }
  const [map, normalMap, arm] = await Promise.all(['diff', 'nor', 'arm'].map(one))
  return { map, normalMap, roughnessMap: arm, aoMap: arm }
}

export interface At { x: number; y?: number; z: number; ry?: number; rx?: number; rz?: number; s?: number }
const O = new THREE.Object3D()
export function matrix(a: At, out = new THREE.Matrix4()) {
  O.position.set(a.x, a.y ?? 0, a.z); O.rotation.set(a.rx ?? 0, a.ry ?? 0, a.rz ?? 0, 'YXZ'); O.scale.setScalar(a.s ?? 1); O.updateMatrix()
  return out.copy(O.matrix)
}
/** One draw call per material however many copies there are. */
export function copies(source: THREE.Object3D, places: At[], o: { cast?: boolean | ((m: THREE.Mesh) => boolean); receive?: boolean } = {}) {
  const g = new THREE.Group()
  source.updateMatrixWorld(true)
  const m = new THREE.Matrix4()
  source.traverse((c) => {
    const mesh = c as THREE.Mesh
    if (!mesh.isMesh) return
    const i = new THREE.InstancedMesh(mesh.geometry, mesh.material as any, places.length)
    places.forEach((p, k) => i.setMatrixAt(k, matrix(p, m).multiply(mesh.matrixWorld)))
    i.castShadow = typeof o.cast === 'function' ? o.cast(mesh) : (o.cast ?? true)
    i.receiveShadow = o.receive ?? true
    i.computeBoundingSphere()
    g.add(i)
  })
  return g
}
export function put(o: THREE.Object3D, a: At) { matrix(a, o.matrix); o.matrix.decompose(o.position, o.quaternion, o.scale); return o }

/** A dry leaf, curled, with the same outline and veins as the print it leaves. */
export function leafGeometry(curl = 1, seed = 3) {
  const rnd = random(seed), g = new THREE.PlaneGeometry(0.0828, 0.1012, 8, 10).rotateX(-Math.PI / 2)
  const p = g.attributes.position, a = 1.6 + rnd() * 1.6, b = 0.6 + rnd()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 0.041, z = p.getZ(i) / 0.05
    p.setY(i, (x * x * 0.0085 * a + z * z * 0.007 * b + Math.abs(x) * 0.003 * Math.sin(z * 5 + seed)) * curl)
  }
  g.computeVertexNormals()
  return g
}
export function leafTexture(): THREE.CanvasTexture {
  const w = 180, h = 220, b = leafBytes(w, h), c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')!, d = g.createImageData(w, h), rnd = random(5)
  const spots = Array.from({ length: 26 }, () => [rnd() * w, rnd() * h, 1 + rnd() * rnd() * 9])
  for (let i = 0; i < w * h; i++) {
    const v = b[i], on = v !== 255, x = i % w, y = Math.floor(i / w)
    let k = on ? 0.55 + (v < 140 ? 0.32 * (1 - v / 140) : 0) + (rnd() - 0.5) * 0.07 : 0.5
    for (const [sx, sy, r] of spots) if ((x - sx) ** 2 + (y - sy) ** 2 < r * r) k *= 0.72
    d.data[i * 4] = 255 * k; d.data[i * 4 + 1] = 255 * k * (0.93 + rnd() * 0.05); d.data[i * 4 + 2] = 255 * k * 0.82; d.data[i * 4 + 3] = on ? 255 : 0
  }
  g.putImageData(d, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
export const merge = (list: THREE.BufferGeometry[]) => mergeGeometries(list)!

/** Loads one file of several models, by the names of its top nodes. Materials become node materials so they can be added to. */
export async function pack(url: string): Promise<Record<string, THREE.Group>> {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(file(url))
  const made = new Map<THREE.Material, THREE.Material>()
  scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const old = m.material as THREE.Material
    if (!made.has(old)) {
      const n = new THREE.MeshStandardNodeMaterial() as any
      for (const k in old) if (k in n && k !== 'type') n[k] = (old as any)[k]
      for (const v of Object.values(n) as any[]) if (v?.isTexture) v.anisotropy = 8
      made.set(old, n)
    }
    m.material = made.get(old)!
    m.castShadow = m.receiveShadow = true
  })
  const out: Record<string, THREE.Group> = {}
  for (const c of [...(scene.children.length === 1 ? scene.children[0].children : scene.children)]) { const g = new THREE.Group(); g.add(c); out[c.name] = g }
  return out
}
