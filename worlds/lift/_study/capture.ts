import * as THREE from 'three/webgpu'
import { CAR } from '../car.ts'
import { LAYER } from '../mirror.ts'
import { FACE } from '../room.ts'

/** Photographs the empty car from its middle and packs it small. Runs in the page. */
export async function capture(renderer: THREE.WebGPURenderer, scene: THREE.Scene, root: THREE.Object3D, hide: THREE.Object3D[]) {
  const big = FACE * 2
  const rt = new THREE.CubeRenderTarget(big, { type: THREE.HalfFloatType, generateMipmaps: false })
  const cam = new THREE.CubeCamera(0.03, 12, rt)
  cam.position.set(0, 1.35, CAR.d / 2)
  for (const c of cam.children) { c.layers.enable(LAYER.direct); c.layers.disable(LAYER.mirror) }
  const were = hide.map((o) => o.visible), env = scene.environment
  for (const o of hide) o.visible = false
  scene.environment = null
  // no wall here can show what another one shows, so for this they are all just pale
  const plain = new THREE.MeshPhysicalNodeMaterial({ color: '#b3aea3', roughness: 0.5 })
  const steels: [THREE.Mesh, THREE.Material][] = []
  root.traverse((x) => { const o = x as THREE.Mesh; if ((o.material as any)?.steel) { steels.push([o, o.material as THREE.Material]); o.material = plain } })
  scene.add(cam)
  for (let i = 0; i < 2; i++) cam.update(renderer, scene)
  cam.removeFromParent()
  for (const [o, was] of steels) o.material = was
  hide.forEach((o, i) => { o.visible = were[i] })
  scene.environment = env
  const out = new Uint32Array(FACE * FACE * 6), from = THREE.DataUtils.fromHalfFloat
  for (let f = 0; f < 6; f++) {
    const a = (await renderer.readRenderTargetPixelsAsync(rt as any, 0, 0, big, big, 0, f)) as Uint16Array
    for (let y = 0; y < FACE; y++) for (let x = 0; x < FACE; x++) {
      const c = [0, 0, 0]
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (let k = 0; k < 3; k++) c[k] += from(a[((y * 2 + dy) * big + x * 2 + dx) * 4 + k]) / 4
      const top = Math.max(c[0], c[1], c[2], 1e-9)
      let e = Math.max(0, Math.min(31, Math.ceil(Math.log2(top / 511)) + 24))
      const k = 2 ** (24 - e), q = (v: number) => Math.min(511, Math.round(v * k))
      out[(f * FACE + y) * FACE + x] = ((e << 27) | (q(c[2]) << 18) | (q(c[1]) << 9) | q(c[0])) >>> 0
    }
  }
  const b = new Uint8Array(out.buffer)
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return btoa(s)
}
