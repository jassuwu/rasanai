import * as THREE from 'three/webgpu'

/**
 * Nearly everything in the room that is not velvet: wood, brass, china, wool, paper. They all carry the same set of
 * maps, blank where there is nothing to say, so the graphics card compiles one material instead of twenty. That is most
 * of the wait at the door.
 */
const one = (r: number, g: number, b: number, srgb = false) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  // Left at nearest, three reads the texel without a sampler, and that is a different shader.
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}
const WHITE = one(255, 255, 255, true), FLAT = one(128, 128, 255), FULL = one(255, 255, 255)

export interface Stuff {
  map?: THREE.Texture | null
  normalMap?: THREE.Texture | null
  /** Roughness in green, metal in blue. */
  arm?: THREE.Texture | null
  color?: THREE.ColorRepresentation
  roughness?: number
  metalness?: number
  /** How strongly the normal map tells. */
  relief?: number
}
export function stuff(o: Stuff = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ color: o.color ?? '#fff', roughness: o.roughness ?? 1, metalness: o.metalness ?? 0, side: THREE.DoubleSide })
  m.map = o.map ?? WHITE
  m.normalMap = o.normalMap ?? FLAT
  m.roughnessMap = m.metalnessMap = o.arm ?? FULL
  m.normalScale.setScalar(o.relief ?? 1)
  return m
}

/** Many of one thing. Every set carries colours, needed or not, so they all share a shader too. */
export function many(g: THREE.BufferGeometry, m: THREE.Material, n: number) {
  const o = new THREE.InstancedMesh(g, m, n)
  o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3)
  o.castShadow = o.receiveShadow = true
  return o
}

/** Moves a model from the library onto the same material. Its panes of glass go: none of them is more than a smudge from the sofa. */
export function restuff(root: THREE.Object3D, change: Stuff = {}) {
  const made = new Map<THREE.Material, THREE.Material>()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const was = mesh.material as THREE.MeshStandardMaterial
    if (was.transparent) { mesh.visible = false; return }
    let m = made.get(was)
    if (!m) made.set(was, m = stuff({ map: was.map, normalMap: was.normalMap, arm: was.roughnessMap, color: was.color, roughness: was.roughness, metalness: was.roughnessMap ? was.metalness : 0, relief: was.normalScale.x, ...change }))
    mesh.material = m
  })
  return root
}

/** Twisted yarn: `around` plies, `along` turns over its length. Light and dark are the ridge and the groove. */
export function twist(around: number, along: number, light: [number, number, number], dark: [number, number, number], edge: number, depth: number, phase = 0) {
  const n = 32, colour = new Uint8Array(n * n * 4), slope = new Uint8Array(n * n * 4)
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    const a = ((x + y) / n) * Math.PI * 2, s = Math.sin(a), c = Math.sin(a + phase)
    const k = Math.min(1, Math.max(0, (c - edge) / (1 - edge))), l = Math.hypot(s * depth, 1)
    for (let q = 0; q < 3; q++) colour[i + q] = dark[q] + (light[q] - dark[q]) * k * (edge > 0 ? k * (3 - 2 * k) / Math.max(k, 1e-3) : 1)
    slope[i] = 128; slope[i + 1] = 128 + (127 * s * depth) / l; slope[i + 2] = 128 + 127 / l
    colour[i + 3] = slope[i + 3] = 255
  }
  const out = [colour, slope].map((d, i) => {
    const t = new THREE.DataTexture(d, n, n)
    t.colorSpace = i ? THREE.NoColorSpace : THREE.SRGBColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4
    t.repeat.set(around, along)
    t.needsUpdate = true
    return t
  })
  return { map: out[0], normalMap: out[1] }
}
