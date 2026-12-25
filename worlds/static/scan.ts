import * as THREE from 'three/webgpu'
import { attribute, normalMap, texture, uv, vec2 } from 'three/tsl'
import { file } from '@core/files'

/** The still room, worked out beforehand by bake/ and kept in a handful of files. */
export interface Baked {
  lumps: Record<string, THREE.BufferGeometry>
  knobs: Record<'channel' | 'volume', number[]>
  /** Where the pyjama cloth lies in the picture of small things: x, y, width, height. */
  sleeve: number[]
  /** One material per set of pictures. They all run the same shader, which is what keeps the first visit short. */
  scan: Record<'wall' | 'teak' | 'floor' | 'props' | 'tv', THREE.MeshStandardNodeMaterial>
  /** The room as the dark glass sees it, unrolled. */
  view: THREE.Texture
  /** What the street lamp shines through. */
  slide: THREE.Texture
}

const at = '/worlds/static/'

export async function picture(name: string, colour = false): Promise<THREE.Texture> {
  const blob = await (await fetch(file(`${at}${name}.webp`))).blob()
  const t = new THREE.Texture(await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }) as any)
  t.flipY = false
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

export async function baked(): Promise<Baked> {
  const sets = ['wall', 'teak', 'floor', 'props', 'tv'] as const
  const [bin, view, slide, ...made] = await Promise.all([
    fetch(file(`${at}room.bin`)).then((r) => r.arrayBuffer()), picture('room-view'), picture('slide-view'),
    ...sets.map((s) => Promise.all([picture(`${s}-col`, true), picture(`${s}-nor`), picture(`${s}-arm`)]).then(([a, b, c]) => material(a, b, c))),
  ])
  const n = new DataView(bin).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, n)))
  const from = 4 + n
  const lumps: Baked['lumps'] = {}
  for (const [name, l] of Object.entries(head.lumps) as [string, any][]) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, from + l.pos, l.count * 3), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, from + l.nor, l.count * 4), 4, true))
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, from + l.uv, l.count * 2), 2))
    g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(bin, from + l.tint, l.count * 4), 4, true))
    g.setIndex(new THREE.BufferAttribute(l.wide ? new Uint32Array(bin, from + l.index, l.triangles * 3) : new Uint16Array(bin, from + l.index, l.triangles * 3), 1))
    lumps[name] = g
  }
  view.minFilter = THREE.LinearMipmapLinearFilter
  slide.wrapS = slide.wrapT = THREE.ClampToEdgeWrapping
  return { lumps, knobs: head.knobs, sleeve: head.sleeve, view, slide, scan: Object.fromEntries(sets.map((s, i) => [s, made[i]])) as Baked['scan'] }
}

function material(col: THREE.Texture, nor: THREE.Texture, arm: THREE.Texture) {
  const m = new THREE.MeshStandardNodeMaterial()
  const c: any = texture(col, uv())
  const a: any = texture(arm, uv())
  m.colorNode = c.rgb.mul((attribute('tint', 'vec4') as any).rgb)
  m.opacityNode = c.a
  m.alphaTest = 0.32
  m.aoNode = a.r
  m.roughnessNode = a.g
  m.metalnessNode = a.b
  // the pictures run downward, the bumps were drawn for ones that run up
  m.normalNode = normalMap(texture(nor, uv()), vec2(1, -1))
  return m
}

/** Gives a mesh made here the same attributes as the baked ones, so that it can share their shader. */
export function asBaked(g: THREE.BufferGeometry) {
  const n = g.attributes.normal
  const count = n.count
  const small = new Int8Array(count * 4)
  for (let i = 0; i < count; i++) { small[i * 4] = Math.round(n.getX(i) * 127); small[i * 4 + 1] = Math.round(n.getY(i) * 127); small[i * 4 + 2] = Math.round(n.getZ(i) * 127) }
  g.setAttribute('normal', new THREE.BufferAttribute(small, 4, true))
  g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(count * 4).fill(255), 4, true))
  return g
}
