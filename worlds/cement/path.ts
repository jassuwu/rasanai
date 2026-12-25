import * as THREE from 'three/webgpu'
import { attribute, float, positionWorld, texture } from 'three/tsl'
import { before } from './before.ts'
import { SIZE } from './field.ts'
import { PITCH } from './street.ts'
import { Skin, dress, slabMesh, weather, type Weather } from './slab.ts'
import type { Mark } from './strokes.ts'
import { EPOCH_DAY } from './time.ts'

const S = 512
const LAYERS = 40
const COUNT = 44
const PLAIN = 4
/** Of the slabs from before the first day, how many are each their own. */
const NEAR = 12

/** How worn a slab is after so many days. A week shows a little, a season is nearly everything. */
export const wear = (days: number) => 1 - 1 / (1 + days / 26)

/**
 * Every earlier day, going away down the street. Those from before the first slab carry only what a street does to wet
 * cement by itself. The rest are read back from what was really done that day, small for the distance and in full underfoot.
 */
export function path(scene: THREE.Scene, renderer: THREE.WebGPURenderer, today: number, grit: THREE.Texture, stain: THREE.Texture, main: Weather, tools: {
  marks(day: number): Promise<Mark[]>
  bake(day: number, marks: Mark[], want: 'small' | 'skin'): Promise<{ small: Uint8Array; half?: Uint16Array; bytes?: Uint8Array }>
}) {
  const data = new Uint8Array(S * S * 4 * LAYERS)
  for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = 128; data[i + 2] = 96 }
  const atlas = new THREE.DataArrayTexture(data, S, S, LAYERS)
  atlas.format = THREE.RGBAFormat
  atlas.type = THREE.UnsignedByteType
  atlas.minFilter = THREE.LinearMipmapLinearFilter
  atlas.magFilter = THREE.LinearFilter
  atlas.generateMipmaps = true
  atlas.anisotropy = 8
  atlas.needsUpdate = true

  const g = new THREE.PlaneGeometry(SIZE / 1000, SIZE / 1000, 1, 1).rotateX(-Math.PI / 2)
  const layer = new THREE.InstancedBufferAttribute(new Float32Array(COUNT), 1), seed = new THREE.InstancedBufferAttribute(new Float32Array(COUNT), 1), age = new THREE.InstancedBufferAttribute(new Float32Array(COUNT), 1)
  layer.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('layer', layer); g.setAttribute('seed', seed); g.setAttribute('worn', age)
  const m = new THREE.MeshPhysicalNodeMaterial()
  const local = (attribute('position', 'vec3') as any).xz.add(SIZE / 2000).mul(1000)
  const t = (texture(atlas, local.div(SIZE)) as any).depth(attribute('layer', 'float').add(0.5).toInt())
  const z = t.b.mul(255).sub(96).div(-12)
  dress(m, { damp: float(0), film: float(0), age: attribute('worn', 'float') }, {
    q: local, seed: attribute('seed', 'float'), slope: t.rg.sub(128 / 255).mul(255 / 90), torn: t.a, pool: float(0), stone: float(0), shade: float(0), z, mean: float(0), world: positionWorld, open: float(1), mirror: float(1),
  }, grit, stain)
  const slabs = new THREE.InstancedMesh(g, m, COUNT)
  slabs.receiveShadow = true
  slabs.castShadow = false
  slabs.frustumCulled = false
  const O = new THREE.Object3D()
  const tilt = (day: number, k: number) => { const h = Math.imul(day * 7 + k, 2654435761) >>> 0; return h / 4294967296 - 0.5 }
  const poses = Array.from({ length: COUNT }, (_, i) => {
    const day = today - 1 - i, w = wear(i + 1)
    // Roots and winters move them a little.
    return { day, x: tilt(day, 1) * 0.008 * w, y: -0.001 - Math.abs(tilt(day, 2)) * 0.013 * w, z: -(i + 1) * PITCH, rx: tilt(day, 3) * 0.014 * w, rz: tilt(day, 4) * 0.012 * w, ry: tilt(day, 5) * 0.006 * w }
  })
  const placeAt = (i: number, hide = false) => { const p = poses[i]; O.position.set(p.x, p.y - (hide ? 0.5 : 0), p.z); O.rotation.set(p.rx, p.ry, p.rz); O.updateMatrix(); slabs.setMatrixAt(i, O.matrix) }
  /** What was here before the first slab has been walked on for years already. */
  const old = (i: number) => (poses[i].day < EPOCH_DAY ? 0.72 + 0.28 * (tilt(poses[i].day, 6) + 0.5) : wear(i + 1))
  for (let i = 0; i < COUNT; i++) { placeAt(i); layer.setX(i, Math.abs(poses[i].day) % PLAIN); seed.setX(i, (Math.abs(poses[i].day) % 977) + 0.13); age.setX(i, old(i)) }
  scene.add(slabs)

  // Two in full: the one you stand over and the one you are walking to.
  const near = [0, 1].map(() => {
    const w = weather(), skin = new Skin(renderer)
    w.light = main.light; w.lamp = main.lamp; w.near = main.near; w.pixel = main.pixel
    w.damp.value = 0; w.film.value = 0
    const mesh = slabMesh(skin, w, grit, stain)
    mesh.visible = false
    scene.add(mesh)
    return { w, skin, mesh, i: -1, used: 0, busy: false }
  })

  const written = new Map<number, Mark[]>(), own = new Map<number, Mark[]>()
  let next = PLAIN
  const put = (l: number, px: Uint8Array) => { data.set(px, l * S * S * 4); atlas.addLayerUpdate(l); atlas.needsUpdate = true }

  async function load() {
    next = PLAIN
    written.clear(); own.clear()
    for (let k = 0; k < PLAIN; k++) put(k, (await tools.bake(-40 - k, before(-40 - k), 'small')).small)
    for (let i = 0; i < COUNT && next < LAYERS; i++) {
      const day = poses[i].day, known = day >= EPOCH_DAY
      // Past the first few nobody can tell one old slab from another.
      if (!known && own.size - written.size >= NEAR) break
      const marks = known ? await tools.marks(day) : before(day)
      if (known) written.set(i, marks)
      own.set(i, marks)
      const l = next++
      put(l, (await tools.bake(day, marks, 'small')).small)
      layer.setX(i, l)
      layer.needsUpdate = true
    }
  }

  let clock = 0
  /** Call with how far down the street the reader stands, in slabs. */
  function attend(at: number, step: number) {
    clock++
    for (let i = Math.max(0, Math.round(at) - 1), e = Math.min(COUNT - 1, i + step); i <= e; i++) {
      if (!own.has(i) || near.some((n) => n.i === i)) continue
      const n = near.filter((x) => !x.busy).sort((a, b) => a.used - b.used)[0]
      if (!n) return
      if (n.i >= 0 && Math.abs(n.i + 1 - at) < Math.abs(i + 1 - at)) continue
      n.busy = true
      if (n.i >= 0) placeAt(n.i)
      n.i = i
      n.used = clock
      n.mesh.visible = false
      slabs.instanceMatrix.needsUpdate = true
      tools.bake(poses[i].day, own.get(i)!, 'skin').then((r) => {
        n.skin.put(0, 0, 2560, 2560, r.half!, r.bytes!)
        const p = poses[i]
        n.w.age.value = old(i); n.w.seed.value = seed.getX(i)
        n.mesh.position.set(p.x, p.y, p.z)
        n.mesh.visible = true
        placeAt(i, true)
        slabs.instanceMatrix.needsUpdate = true
        n.busy = false
      })
    }
    for (const n of near) if (n.i >= 0 && Math.abs(n.i + 1 - at) < 1.5) n.used = clock
  }
  return { slabs, poses, load, attend, written, count: COUNT, near: near.map((n) => n.mesh) }
}
