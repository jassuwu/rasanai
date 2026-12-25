import * as THREE from 'three/webgpu'
import { file } from '@core/files'

interface Part { v: number; i: number; wide: boolean; position: number; normal: number; uv: number; index: number; light: number[]; shift: number[] }
interface Head { meshes: Record<string, Part>; grid: { dim: number[]; lo: number[]; hi: number[]; at: number } }

/** The car, sculpted and lit offline by bake/. Each part carries how much of each window it sees. */
export async function openCar(url: string) {
  const buf = await (await fetch(file(url))).arrayBuffer()
  const n = new Uint32Array(buf, 0, 1)[0]
  const head: Head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)))
  const base = 4 + n
  return {
    names: Object.keys(head.meshes),
    /** One geometry per copy: two seats share their shape, not their light. */
    part(name: string): { geometry: THREE.BufferGeometry; shift: number }[] {
      const p = head.meshes[name]
      if (!p) throw new Error('no part ' + name)
      const position = new THREE.BufferAttribute(new Float32Array(buf, base + p.position, p.v * 3), 3)
      const normal = new THREE.BufferAttribute(new Int16Array(buf, base + p.normal, p.v * 4), 4, true)
      const uv = new THREE.BufferAttribute(new Float32Array(buf, base + p.uv, p.v * 2), 2)
      const index = new THREE.BufferAttribute(p.wide ? new Uint32Array(buf, base + p.index, p.i) : new Uint16Array(buf, base + p.index, p.i), 1)
      return p.light.map((at, k) => {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', position); g.setAttribute('normal', normal); g.setAttribute('uv', uv); g.setIndex(index)
        g.setAttribute('seen', new THREE.BufferAttribute(new Uint8Array(buf, base + at, p.v * 4), 4, true))
        g.computeBoundingSphere()
        return { geometry: g, shift: p.shift[k] }
      })
    },
    /** First order harmonics of window light on a coarse grid, for whoever moves about in here. */
    grid() {
      const [x, y, z] = head.grid.dim
      const src = new Float32Array(buf, base + head.grid.at, x * y * z * 16)
      const half = new Uint16Array(src.length)
      for (let i = 0; i < src.length; i++) half[i] = THREE.DataUtils.toHalfFloat(src[i])
      const t = new THREE.Data3DTexture(half, x, y, z * 4)
      t.type = THREE.HalfFloatType
      t.format = THREE.RGBAFormat
      t.minFilter = t.magFilter = THREE.LinearFilter
      t.needsUpdate = true
      return { texture: t, lo: new THREE.Vector3().fromArray(head.grid.lo), hi: new THREE.Vector3().fromArray(head.grid.hi), slabs: z }
    },
  }
}
export type CarFile = Awaited<ReturnType<typeof openCar>>
