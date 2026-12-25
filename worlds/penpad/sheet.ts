// The top sheet: its shape when it lies, curls or is lifted, and how it takes the light.
import * as THREE from 'three/webgpu'
import {
  Fn, abs, attribute, cameraPosition, clamp, cross, dot, exp, float, floor, fract, frontFacing, fwidth, max, mix, normalView, normalize, positionWorld, pow, sin, smoothstep,
  texture, transformNormalToView, uniform, uv, vec2, vec3, vec4, wgslFn,
} from 'three/tsl'
import type { Field } from './ink/field'
import { H, W } from './ink/size'
import { TOOTH_SIZE } from './ink/tooth'
import { LOOK } from './ink/wgsl'

export const SW = W / 1000
export const SH = H / 1000
const TUBE = new THREE.Vector3(0.02, 0.93, -0.97)
const inkColour: any = wgslFn(LOOK)
void TOOTH_SIZE

export interface PageLook {
  /** Toward the sun, world space. */
  sun: { value: THREE.Vector3 }
  sunColour: { value: THREE.Color }
  /** 0..1, how well the tube is doing. */
  tube: { value: number }
}

/** Living page: reads the ink fields and lets light find every groove and wet bead. */
export function pageMaterial(f: Field, look: PageLook) {
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide })
  const at: any = uv()
  const mm: any = at.mul(vec2(W, H))
  // the picture is rebuilt from smaller frames, so it wants its textures sharper than one frame can show
  const dye: any = texture(f.dye, at).bias(float(-0.8))
  const film: any = texture(f.film, at).bias(float(-0.8))
  const toothAt = (p: any): any => texture(f.tooth, p.div(60))
  const paper = toothAt(mm)
  // the same 60 mm again, turned and stretched, hides the repeat
  const cloud = toothAt(mm.mul(0.31).add(17)).a.mul(0.6).add(toothAt(vec2(mm.y, mm.x).mul(0.13)).a.mul(0.4))

  const height: any = Fn(([p]: any) => {
    const u2 = p.div(vec2(W, H))
    const d: any = texture(f.dent, u2)
    const w: any = texture(f.film, u2)
    const wet = clamp(w.r, 0, 1.4)
    const t = toothAt(p).r.sub(0.5).mul(mix(0.038, 0.006, smoothstep(0.05, 0.5, w.r)))
    return t.sub(exp(d.r.mul(-0.9)).oneMinus().mul(0.24)).add(clamp(d.g, 0, 1.5).mul(0.016)).add(wet.mul(0.035))
  })
  const step: any = max((fwidth(mm) as any).x.add((fwidth(mm) as any).y).mul(0.5), 60 / 1024)
  const h0 = height(mm)
  const slope = vec2(height(mm.add(vec2(step, 0))).sub(h0), height(mm.add(vec2(0, step))).sub(h0)).div(step)

  const T: any = normalize(transformNormalToView(attribute('along', 'vec3')))
  const facing: any = normalView
  const B: any = cross(facing, T).negate()
  const silver: any = exp(film.b.mul(-2.4)).oneMinus()
  // every flake of glitter lies its own way
  const cell: any = floor(mm.mul(6.5))
  const rnd = (k: number): any => fract(sin(dot(cell, vec2(12.9898 + k, 78.233 - k * 3))).mul(43758.5453))
  const flake = vec2(rnd(0).sub(0.5), rnd(4).sub(0.5)).mul(silver).mul(0.9)
  m.normalNode = normalize(facing.sub(T.mul(slope.x.add(flake.x))).sub(B.mul(slope.y.add(flake.y))))

  const base = vec3(0.845, 0.822, 0.752).mul(cloud.sub(0.5).mul(0.07).add(1)).mul(paper.r.sub(0.5).mul(0.05).add(1))
  // thumbs have been here: greyer toward the corner that gets lifted, sunburnt along the edges
  const rim = smoothstep(0, 0.09, clamp(at.x.min(at.x.oneMinus()).min(at.y.oneMinus()), 0, 1))
  const aged = base.mul(mix(vec3(0.955, 0.925, 0.86), vec3(1), rim))
  const grime = smoothstep(0.42, 0.0, at.sub(vec2(0.0, 1.02)).length()).mul(cloud.mul(0.8).add(0.3)).mul(0.13)
  const sheet = aged.mul(float(1).sub(grime))
  const c: any = inkColour(sheet, dye, film)
  // light sinks into a groove
  const pit = exp(texture(f.dent, at).r.mul(-0.9)).oneMinus()
  const shine = smoothstep(0.34, 0.66, film.r)
  // wet ink is deeper than the same ink dry
  m.colorNode = vec4(c.mul(pit.mul(-0.1).add(1)).mul(shine.mul(-0.3).add(1)), 1)

  const wet = smoothstep(0.03, 0.3, film.r).mul(0.4).max(shine)
  const loaded: any = exp(max(dye.r, max(dye.g, dye.b)).mul(-0.55)).oneMinus()
  const lead: any = exp(dye.a.mul(-1.9)).oneMinus()
  // small beads seen from far away are a sheen, not a hundred sparks
  const spread: any = (fwidth(slope) as any).length()
  const flatRough: any = mix(mix(mix(0.93, 0.66, loaded), 0.45, lead), 0.1, wet)
  const rough: any = flatRough.mul(flatRough).add(spread.mul(spread).mul(0.7).min(0.3)).sqrt()
  m.roughnessNode = mix(rough, 0.3, silver.mul(wet.mul(-0.5).add(1)))
  m.metalnessNode = silver.mul(0.85)
  m.specularIntensityNode = mix(mix(mix(0.22, 0.28, loaded), 0.7, lead), 1, wet)
  // dried ballpoint paste throws back a little copper
  m.specularColorNode = mix(vec3(1), vec3(1.5, 0.75, 0.95), loaded.mul(wet.oneMinus()).mul(silver.oneMinus()).mul(0.7))

  // sun on the far side of a lifted sheet comes through it
  const N: any = normalize(cross(positionWorld.dFdx(), positionWorld.dFdy()))
  const eye = normalize(cameraPosition.sub(positionWorld))
  const same = dot(N, look.sun as any).mul(dot(N, eye))
  const through = c.mul(vec3(1, 0.86, 0.62)).mul(look.sunColour as any).mul(smoothstep(0, -0.35, same)).mul(0.16)
  // the tube over the counter, and the ceiling it lights, lying in whatever is still wet
  const tilted: any = normalize(vec3(slope.x.negate(), 1, slope.y.negate()))
  const ray: any = tilted.mul(dot(tilted, eye).mul(2)).sub(eye)
  const up: any = ray.mul(float(TUBE.y).sub(positionWorld.y).div(max(ray.y, 0.05))).add(positionWorld)
  const off: any = up.z.sub(TUBE.z), ends = smoothstep(0.8, 0.5, abs(up.x.sub(TUBE.x)))
  const lamp = exp(off.mul(off).div(-0.02)).mul(ends).mul(2.6).add(exp(off.mul(off).div(-0.22)).mul(0.17))
  m.emissiveNode = through.add(vec3(0.86, 1, 0.95).mul(lamp).mul(shine).mul(look.tube as any))
  void pow
  return m
}

/**
 * Sheets nobody is writing on: flat pictures, all with one material. `age` per vertex turns them yellow. `cups` stand in
 * the way of a sheet that is turned over on a narrow counter, so it lies round them.
 */
export function flatMaterial(picture: THREE.Texture, ages = false, cups: { at: THREE.Vector3; rim: number; radius: number }[] = []) {
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.92, specularIntensity: 0.3 })
  const t: any = texture(picture, uv())
  const paper: any = ages ? mix(vec3(0.845, 0.822, 0.752), vec3(0.8, 0.735, 0.6), attribute('age', 'float') as any) : vec3(0.845, 0.822, 0.752)
  // from behind, ink is a rumour
  const ink: any = t.rgb.mul(t.rgb)
  if (cups.length) {
    const w: any = positionWorld
    m.maskNode = cups.map((c) => w.xz.sub((uniform(c.at) as any).xz).length().greaterThan(c.radius - 0.002).or(w.y.greaterThan(c.rim - 0.004))).reduce((a: any, b: any) => a.and(b))
  }
  m.colorNode = vec4(mix(mix(vec3(1), ink, 0.12), ink, float(frontFacing as any)).mul(paper), 1)
  return m
}

export interface Bend {
  /** Unit direction in the sheet, from the free corner inward: which way it rolls up. */
  dx: number
  dz: number
  /** Metres of sheet that have left the pad, measured from the free corner along that direction. */
  free: number
  /** Roll radius and how far round it goes, radians. */
  radius: number
  turn: number
}

const NX = 72
const NZ = 56

export interface Sheet {
  mesh: THREE.Mesh
  bend: Bend
  /** 0..1 how much the free corner still stands up by itself. */
  curl: number
  /** A small push down around a point, metres. */
  press: { x: number; z: number; amount: number }
  /** Height over the pad of a lying sheet at page coordinates in metres. */
  heightAt(x: number, z: number): number
  /** Where a bit of the sheet is right now, local to the pad. */
  place(x: number, z: number, out: THREE.Vector3): THREE.Vector3
  update(): void
}

export function sheet(material: THREE.Material, seed = 0): Sheet {
  const g = new THREE.PlaneGeometry(SW, SH, NX, NZ)
  const count = (NX + 1) * (NZ + 1)
  const pos = g.attributes.position as THREE.BufferAttribute
  const nor = g.attributes.normal as THREE.BufferAttribute
  const uvs = g.attributes.uv as THREE.BufferAttribute
  const along = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  g.setAttribute('along', along)
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) uvs.setXY(j * (NX + 1) + i, i / NX, j / NZ)
  // wind it so that the front faces up
  const index: number[] = []
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1
    index.push(a, c, b, b, c, d)
  }
  g.setIndex(index)
  pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage); along.setUsage(THREE.DynamicDrawUsage)
  const mesh = new THREE.Mesh(g, material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3()

  const s: Sheet = {
    mesh, curl: 1,
    bend: { dx: 0.76, dz: -0.65, free: 0, radius: 0.03, turn: 0 },
    press: { x: 0, z: 0, amount: 0 },
    heightAt(x, z) {
      const u = x / SW, w = z / SH
      // damp hands and many hot afternoons
      let h = 0.00042 * (Math.sin(u * 5.1 + seed) * Math.sin(w * 4.3 + 1.7 + seed) + 0.6 * Math.sin(u * 9.7 + w * 6.1 + seed * 2)) + 0.00011 * Math.sin(u * 27 + 2 * Math.sin(w * 7 + seed)) * Math.sin(w * 19 + u * 6 + seed) + 0.00095
      const c = Math.max(0, 1 - Math.hypot(x / 0.082, (SH - z) / 0.068))
      h += s.curl * 0.0125 * c * c
      const l = Math.max(0, 1 - Math.hypot((SW - x) / 0.05, (SH - z) / 0.045))
      h += s.curl * 0.0032 * l * l
      const e = (x - s.press.x) ** 2 + (z - s.press.z) ** 2
      return h * (1 - s.press.amount * Math.exp(-e / 0.0005)) * Math.min(1, z / 0.012)
    },
    place(x, z, out) {
      const { dx, dz, free, radius, turn } = s.bend
      const h = s.heightAt(x, z)
      if (free <= 0) return out.set(x - SW / 2, h, z - SH / 2)
      // distance past the fold line; the corner itself is `free` past it
      const cx = 0, cz = SH
      const d = (x - cx) * dx + (z - cz) * dz
      const past = free - d
      if (past <= 0) return out.set(x - SW / 2, h, z - SH / 2)
      const arc = radius * turn
      let run: number, up: number
      if (past < arc) { run = radius * Math.sin(past / radius); up = radius * (1 - Math.cos(past / radius)) } else {
        const k = past - arc
        run = radius * Math.sin(turn) + k * Math.cos(turn)
        up = radius * (1 - Math.cos(turn)) + k * Math.sin(turn)
      }
      // the foot of this point on the fold line, then out along the roll
      const fx = x + past * dx, fz = z + past * dz
      return out.set(fx - run * dx - SW / 2, h * Math.max(0, 1 - past / 0.03) + up + 0.0006, fz - run * dz - SH / 2)
    },
    update() {
      const p = pos.array as Float32Array
      for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
        s.place((i / NX) * SW, (j / NZ) * SH, v)
        const k = (j * (NX + 1) + i) * 3
        p[k] = v.x; p[k + 1] = v.y; p[k + 2] = v.z
      }
      const na = nor.array as Float32Array, ta = along.array as Float32Array
      for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
        const k = j * (NX + 1) + i
        const l = (i > 0 ? k - 1 : k) * 3, r = (i < NX ? k + 1 : k) * 3
        const t = (j > 0 ? k - NX - 1 : k) * 3, d = (j < NZ ? k + NX + 1 : k) * 3
        a.set(p[r] - p[l], p[r + 1] - p[l + 1], p[r + 2] - p[l + 2])
        b.set(p[d] - p[t], p[d + 1] - p[t + 1], p[d + 2] - p[t + 2])
        n.crossVectors(b, a).normalize()
        a.normalize()
        na[k * 3] = n.x; na[k * 3 + 1] = n.y; na[k * 3 + 2] = n.z
        ta[k * 3] = a.x; ta[k * 3 + 1] = a.y; ta[k * 3 + 2] = a.z
      }
      pos.needsUpdate = nor.needsUpdate = along.needsUpdate = true
    },
  }
  s.update()
  return s
}
export { uniform }
