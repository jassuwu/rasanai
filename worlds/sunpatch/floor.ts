// Boards, one by one: each is cut from a scan of an old pine floor, laid a little uneven, with dust in the gaps.
import * as THREE from 'three/webgpu'
import {
  attribute, cameraPosition, float, fract, mix, mx_noise_float, normalMap, normalWorld, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3,
} from 'three/tsl'
import { maps } from '@core/assets'
import { random } from '@core/feel'
import { grains, noise } from './grain.ts'
import { light } from './sun.ts'
import { picture } from '@core/picture'

export const ROOM = { x0: -2.55, x1: 2.35, z1: 5.3, h: 2.95 }
const SEAMS = [144, 459, 775, 1089, 1406, 1721, 2038, 2351, 2668, 2979, 3297, 3610, 3929]
const TILE = 1.62
const LEAN = 13

/** Marks in the floor dust, 0 clean .. 1 undisturbed. Painted by whatever drags across it. */
export const wipe = { size: 512, x0: -1.9, z0: 0, w: 4, texture: null as unknown as THREE.DataTexture, data: null as unknown as Uint8Array }

/** The hand and the arm over the boards, as three fat lines: from (w is how thick) and to. */
export const overhead = [0, 1, 2].map(() => ({ a: uniform(new THREE.Vector4(0, -9, 0, 0.03)), b: uniform(new THREE.Vector3(0, -9, 0)) }))

export async function boards(): Promise<{ mesh: THREE.Group; material: THREE.MeshPhysicalNodeMaterial }> {
  const load = async (name: string, srgb: boolean, along: number) => {
    const t = await picture(`/worlds/sunpatch/floor/${name}.webp`)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    // Seen from 9 cm up every tap counts, and only the colour shows a missing one.
    t.anisotropy = along
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    return t
  }
  const [diff, nor, arm, fine] = await Promise.all([load('diff', true, 8), load('nor', false, 4), load('arm', false, 2), maps('plywood')])
  const rnd = random('boards')
  const pos: number[] = [], nrm: number[] = [], uvs: number[] = [], own: number[] = [], ix: number[] = []
  const width = 0.1255, gap = 0.0021
  const across = [[0, -0.007, -1], [0, -0.0012, -0.9], [0.0012, -0.0001, -0.2], [0.004, 0, 0], [width * 0.33, 0, 0], [width * 0.66, 0, 0], [width - gap - 0.004, 0, 0], [width - gap - 0.0012, -0.0001, 0.2], [width - gap, -0.0012, 0.9], [width - gap, -0.007, 1]]
  const rows = Math.ceil((ROOM.x1 - ROOM.x0) / width)
  for (let r = 0; r < rows; r++) {
    let z = -0.02 - rnd() * 1.8
    while (z < ROOM.z1) {
      const long = rnd.range(1.3, 2.9)
      const x = ROOM.x0 + r * width
      const row = rnd.int(0, SEAMS.length - 1)
      const from = (SEAMS[row] + LEAN) / 4096
      const wide = (((SEAMS[(row + 1) % 13] - SEAMS[row] + 4096) % 4096) - LEAN * 2) / 4096
      const off = rnd()
      const flip = rnd.chance(0.5) ? 1 : -1
      const lift = rnd.normal() * 0.00022, tilt = rnd.normal() * 0.0016, cup = rnd.range(-0.0003, 0.0002)
      const shade = rnd.range(0.82, 1.1), warm = rnd()
      const steps = 9
      const base = pos.length / 3
      for (let i = 0; i <= steps; i++) {
        const k = i / steps
        const end = Math.min(k, 1 - k) * long
        for (const [ax, ay, nx] of across) {
          const f = ax / (width - gap)
          const wave = Math.sin(k * 5 + off * 20) * 0.00015
          pos.push(x + ax, ay + lift + (f - 0.5) * tilt * width + cup * (1 - (f * 2 - 1) ** 2) + wave - (end < 0.001 ? 0.0006 : 0), Math.max(-0.02, z + k * (long - 0.0016)))
          const n = Math.hypot(nx, 1 - Math.abs(nx) * 0.9)
          nrm.push(nx / n + tilt * -1 + cup * (f * 2 - 1) * 30, (1 - Math.abs(nx) * 0.9) / n, Math.cos(k * 5 + off * 20) * -0.0009)
          uvs.push(off + flip * (k * long) / TILE, 1 - (from + wide * f))
          own.push(shade, warm, Math.min(1, Math.min(f, 1 - f) * 14))
        }
      }
      const n = across.length
      for (let i = 0; i < steps; i++) for (let j = 0; j < n - 1; j++) { const a = base + i * n + j; ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1) }
      z += long
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setAttribute('board', new THREE.Float32BufferAttribute(own, 3))
  g.setIndex(ix)

  wipe.data = new Uint8Array(wipe.size * wipe.size * 4).fill(255)
  wipe.texture = new THREE.DataTexture(wipe.data, wipe.size, wipe.size, THREE.RGBAFormat)
  wipe.texture.magFilter = wipe.texture.minFilter = THREE.LinearFilter
  wipe.texture.needsUpdate = true

  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 })
  const board = attribute('board', 'vec3') as any
  const p = positionWorld
  const c = texture(diff, uv())
  const a = texture(arm, uv())
  const small = vec2(p.z.mul(4).add(board.x.mul(7)), p.x.mul(4))
  const grain = texture(fine.map, small)
  const worn = noise(p.x.mul(1.3), p.z.mul(0.9), 'r').mul(0.5).add(0.5)
  // Feet have polished a way from the door to the window; sun has bleached what is under it.
  const path = smoothstep(0.9, 0.1, p.x.sub(0.55).abs()).mul(0.5)
  const bleach = smoothstep(3.4, 0.4, p.z).mul(smoothstep(1.7, 0.4, p.x.sub(0.1).abs()))
  let wood: any = c.rgb.mul(board.x).mul(mix(vec3(1), vec3(1.05, 0.95, 0.84), board.y))
  wood = wood.mul(grain.r.mul(0.9).add(0.62))
  wood = mix(wood, wood.dot(vec3(0.3, 0.6, 0.1)).mul(vec3(1.32, 1.04, 0.74)), bleach.mul(0.34))
  wood = mix(wood, wood.dot(vec3(0.35, 0.55, 0.1)).mul(vec3(1.74, 1.58, 1.18)), light.silver)
  // Dust shows when you look along the floor, never from above.
  const view = cameraPosition.sub(p).normalize()
  const graze = float(1).sub(view.y.abs()).pow(5)
  const speck = grains(p.x.add(board.x), p.z.add(board.y))
  const cloud = noise(p.x.mul(5), p.z.mul(3), 'g').mul(0.5).add(0.5)
  const kept = texture(wipe.texture, vec2(p.x.sub(wipe.x0).div(wipe.w), p.z.sub(wipe.z0).div(wipe.w))).r
  const dust = speck.mul(0.55).add(cloud.mul(0.15)).mul(graze.mul(0.9).add(0.05)).mul(kept.mul(0.9).add(0.1)).mul(board.z.oneMinus().mul(0.8).add(1)).clamp(0, 0.85)
  let clear: any = float(1)
  for (const { a, b } of overhead) {
    const from = (a as any).xyz, ab = (b as any).sub(from), k = p.sub(from).dot(ab).div(ab.dot(ab).max(1e-6)).clamp(0, 1)
    clear = clear.mul(p.sub(from.add(ab.mul(k))).length().sub((a as any).w).max(0).div(-0.017).exp().mul(0.8).oneMinus())
  }
  m.colorNode = mix(wood, vec3(0.47, 0.43, 0.37), dust.mul(0.5)).mul(clear.mul(0.5).add(0.5))
  // Old varnish: satin where it lasts, dull where it is gone.
  const scratch = noise(p.x.mul(420), p.z.mul(7), 'b').smoothstep(0.35, 0.6)
  m.roughnessNode = a.g.mul(0.42).add(0.16).add(worn.mul(0.14)).sub(path.mul(0.10)).add(dust.mul(0.35)).add(scratch.mul(0.10)).clamp(0.2, 1)
  m.aoNode = clear.mul(a.r).mul(smoothstep(0, 0.35, board.z).mul(0.5).add(0.5))
  const n1 = texture(nor, uv()).xyz.mul(2).sub(1)
  const n2 = texture(fine.normalMap, small).xyz.mul(2).sub(1)
  const wander = noise(p.x.mul(17), p.z.mul(2.2), 'a')
  m.normalNode = normalMap(vec3(n1.xy.add(n2.yx.mul(vec2(0.55, 0.55))).add(vec2(0, wander.mul(0.035))), n1.z).mul(0.5).add(0.5), vec2(0.9))
  m.specularIntensity = 0.75
  const mesh = new THREE.Mesh(g, m)
  mesh.receiveShadow = true

  const under = new THREE.MeshStandardNodeMaterial({ roughness: 1 })
  under.colorNode = vec3(0.16, 0.135, 0.11).mul(fract(mx_noise_float(p.mul(140)).mul(3)).mul(0.6).add(0.6))
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, ROOM.z1 + 0.1), under)
  bed.rotation.x = -Math.PI / 2
  bed.position.set((ROOM.x0 + ROOM.x1) / 2, -0.0045, ROOM.z1 / 2)
  bed.receiveShadow = true
  // After the boards, so that only what shows through the gaps is ever shaded.
  bed.renderOrder = 1
  void normalWorld
  const group = new THREE.Group()
  group.add(mesh, bed)
  return { mesh: group, material: m }
}
