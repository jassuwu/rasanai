import * as THREE from 'three/webgpu'
import {
  attribute, bumpMap, cameraPosition, clamp, dot, exp, float, Fn, length, max, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float,
  normalize, normalWorld, positionWorld, pow, reflector, smoothstep, texture, uniform, uniformArray, vec2, vec3, vec4, cameraViewMatrix, If, Loop, sqrt,
} from 'three/tsl'
import { maps } from '@core/assets'
import { clamp as cl, random } from '@core/feel'
import { BACK, beam, FRONT, GOLD, LEFT, light, RIGHT, SUN, TOP } from './place.ts'
import { gild } from './sun.ts'
import { tea } from './tea.ts'

const X0 = -0.72, X1 = 0.72
const CELL = 0.0048
const NX = Math.round((X1 - X0) / CELL)
const NZ = Math.round((FRONT - BACK) / CELL)

/**
 * A counter of soldered zinc sheet, wiped and wetted since four. Spilled tea is a thin film that really runs: it holds
 * its edge until it is deep enough to break it, follows the dents, finds the front edge and drips.
 */
export async function zinc(o: { drip(x: number, z: number, volume: number): void }) {
  const rnd = random('zinc')
  const n = NX * NZ
  const h = new Float32Array(n), flow = new Float32Array(n), stain = new Float32Array(n), bed = new Float32Array(n), hold = new Float32Array(n)
  const half = new Uint16Array(n * 2)
  const map = new THREE.DataTexture(half as any, NX, NZ, THREE.RGFormat, THREE.HalfFloatType)
  map.minFilter = map.magFilter = THREE.LinearFilter
  map.needsUpdate = true

  const waves = Array.from({ length: 7 }, () => ({ x: rnd.range(3, 19), z: rnd.range(3, 19), p: rnd() * 6.28, a: rnd.range(0.00012, 0.00034) }))
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = X0 + (i + 0.5) * CELL, z = BACK + (j + 0.5) * CELL
    let b = -(z - BACK) * 0.017
    for (const w of waves) b += Math.sin(x * w.x + z * w.z + w.p) * w.a * 2.2
    bed[j * NX + i] = b
    hold[j * NX + i] = 0.0011 + (Math.sin(i * 0.31 + 2 * Math.sin(j * 0.17)) * Math.cos(j * 0.27 + 1.4 * Math.sin(i * 0.13))) * 0.0003
  }
  let x0 = NX, x1 = -1, z0 = NZ, z1 = -1
  let awake = 0
  const wake = (i: number, j: number, r: number) => { x0 = Math.min(x0, i - r); x1 = Math.max(x1, i + r); z0 = Math.min(z0, j - r); z1 = Math.max(z1, j + r); x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(NX - 1, x1); z1 = Math.min(NZ - 1, z1); awake = 6 }
  const edge = new Float32Array(NX)

  function add(x: number, z: number, volume: number, speed = 1) {
    const ci = (x - X0) / CELL - 0.5, cj = (z - BACK) / CELL - 0.5
    const r = 1.2 + cl(speed / 4) * 1.6
    const R = Math.ceil(r) + 1
    const i0 = Math.round(ci), j0 = Math.round(cj)
    let sum = 0
    for (let pass = 0; pass < 2; pass++) for (let j = j0 - R; j <= j0 + R; j++) for (let i = i0 - R; i <= i0 + R; i++) {
      if (i < 0 || j < 0 || i >= NX || j >= NZ) continue
      const d = Math.hypot(i - ci, j - cj) / r
      const w = Math.max(0, 1 - d * d)
      if (pass === 0) sum += w
      else if (w > 0 && sum > 0) h[j * NX + i] += (volume * w) / sum / (CELL * CELL)
    }
    wake(i0, j0, R + 2)
  }

  function step(dt: number) {
    if (awake <= 0 || x1 < 0) return
    let moving = 0
    const k = Math.min(0.24, dt * 13)
    for (let pass = 0; pass < 3; pass++) {
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
        const c = j * NX + i
        const a = h[c]
        if (a < 0.00006) continue
        const pa = a + bed[c]
        let out = 0
        for (let d = 0; d < 4; d++) {
          const ni = i + (d === 0 ? 1 : d === 1 ? -1 : 0), nj = j + (d === 2 ? 1 : d === 3 ? -1 : 0)
          if (ni < 0 || ni >= NX || nj < 0) continue
          let q: number
          if (nj >= NZ) {
            if (a < 0.0007) continue
            q = a * 0.22
            edge[i] += q * CELL * CELL
            out += q
            continue
          }
          const m = nj * NX + ni
          const drop = pa - (h[m] + bed[m])
          if (drop <= 0) continue
          // a dry neighbour is a wall until the film stands high enough to topple over its own edge
          if (h[m] < 0.0001 && a < hold[c]) continue
          q = Math.min(drop * k, a * 0.24) * Math.min(1, a / 0.0008)
          flow[m] += q
          out += q
        }
        flow[c] -= out
        moving = Math.max(moving, out)
      }
      let gx0 = x0, gx1 = x1, gz0 = z0, gz1 = z1
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
        const c = j * NX + i
        if (flow[c] !== 0) {
          h[c] = Math.max(0, h[c] + flow[c])
          flow[c] = 0
          if (h[c] > 0.0002) { if (i - 2 < gx0) gx0 = Math.max(0, i - 2); if (i + 2 > gx1) gx1 = Math.min(NX - 1, i + 2); if (j - 2 < gz0) gz0 = Math.max(0, j - 2); if (j + 2 > gz1) gz1 = Math.min(NZ - 1, j + 2) }
        }
      }
      x0 = gx0; x1 = gx1; z0 = gz0; z1 = gz1
    }
    for (let i = 0; i < NX; i++) if (edge[i] > 0) {
      let v = 0
      const to = Math.min(NX, i + 4)
      for (let m = i; m < to; m++) v += edge[m]
      if (v > 6e-8 * (0.6 + rnd())) { for (let m = i; m < to; m++) edge[m] = 0; o.drip(X0 + (i + 2) * CELL, FRONT + 0.004, v) }
    }
    if (moving < 1.2e-6) awake -= dt; else awake = 6
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const c = j * NX + i
      if (h[c] > 0.00025) stain[c] = Math.min(1, stain[c] + dt * 0.5)
      // surface tension: nothing in it is sharper than a couple of cells
      const l = i > 0 ? h[c - 1] : 0, r = i < NX - 1 ? h[c + 1] : 0, u = j > 0 ? h[c - NX] : 0, d = j < NZ - 1 ? h[c + NX] : h[c]
      half[c * 2] = THREE.DataUtils.toHalfFloat((h[c] * 2 + l + r + u + d) * (1000 / 6))
      half[c * 2 + 1] = THREE.DataUtils.toHalfFloat(stain[c])
    }
    map.needsUpdate = true
  }

  // --- the picture of it
  const patina = await maps('concrete_floor_worn_001', { repeat: [2.6, 0.8] })
  const scuffs = await maps('rust_coarse_01', { repeat: [3.1, 0.9] })
  const mirror = reflector({ resolutionScale: 0.34, bounces: false, generateMipmaps: true }) as any
  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, roughness: 0.5 })
  /** Glasses standing here: x, z, how full, 0. */
  const standing = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0))
  const glasses = uniformArray(standing, 'vec4') as any
  const wetness = uniform(1)
  const strength = uniform(1)

  const p = positionWorld
  const xz = vec2(p.x, p.z)
  const grid = vec2(p.x.sub(X0).div(X1 - X0), p.z.sub(BACK).div(FRONT - BACK))
  const film = texture(map, grid) as any
  // the film is coarser than its picture: a ring of samples rounds off the steps
  const wide = Fn(() => {
    const sum = (texture(map, grid) as any).x.mul(2).toVar()
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; sum.addAssign((texture(map, grid.add(vec2((Math.cos(a) * CELL * 1.5) / (X1 - X0), (Math.sin(a) * CELL * 1.5) / (FRONT - BACK)))) as any).x) }
    return vec2(sum.div(8), film.y)
  })() as any
  const at = (dx: number, dz: number) => (texture(map, grid.add(vec2(dx / (X1 - X0), dz / (FRONT - BACK)))) as any).x
  const e = CELL * 1.1
  const ragged = mx_noise_float(xz.mul(38)).mul(0.04)
  const spill = smoothstep(0.17, 0.27, wide.x.add(ragged)).mul(smoothstep(0, 0.004, float(FRONT).sub(p.z).add(0.002))).toVar()
  const spillTilt = vec2(at(-e, 0).sub(at(e, 0)), at(0, -e).sub(at(0, e))).mul(0.001 / (2 * e)).mul(1.5)

  // water left by the last wipe: long smears along the counter, broken into beads where it is nearly dry
  const smear = mx_fractal_noise_float(vec2(p.x.mul(3.1), p.z.mul(9)).add(4.2), 4)
  const water = smoothstep(-0.12, 0.2, smear).mul(wetness).toVar()
  const cells = mx_worley_noise_float(xz.mul(120).add(mx_noise_float(xz.mul(40)).mul(0.6))) as any
  const beadZone = smoothstep(-0.3, 0.02, smear).mul(smoothstep(0.2, 0.02, smear)).mul(wetness)
  const bead = smoothstep(0.42, 0.18, cells).mul(smoothstep(0.35, 0.7, mx_noise_float(xz.mul(75)).mul(0.5).add(0.5))).mul(beadZone).toVar()

  const pat = (texture(patina.map, vec2(p.x.mul(1.3), p.z.mul(1.3))) as any).rgb
  const patArm = (texture(patina.roughnessMap, vec2(p.x.mul(1.3), p.z.mul(1.3))) as any).g
  const scr = (texture(scuffs.map, vec2(p.x.mul(2.1), p.z.mul(2.1)).add(0.37)) as any).g
  const dull = clamp(pat.g.mul(1.9).sub(0.18), 0, 1)
  const hair = mx_noise_float(vec2(p.x.mul(46).add(p.z.mul(9)), p.z.mul(1500))).mul(0.5).add(0.5)
  // years of glass bottoms
  const ring = Fn(() => {
    const sum = float(0).toVar()
    const c = xz.mul(9.5)
    const f = c.fract().sub(0.5), id = c.floor()
    const r1 = mx_noise_float(id.mul(7.13).add(3.7)), r2 = mx_noise_float(id.mul(5.31).add(9.1))
    const d = length(f.sub(vec2(r1, r2).mul(0.28)))
    sum.addAssign(smoothstep(0.03, 0.0, d.sub(0.23).abs()).mul(smoothstep(-0.1, 0.25, r1.sub(r2))))
    return sum
  })()
  const base = mix(vec3(0.43, 0.445, 0.45), vec3(0.115, 0.12, 0.122), dull).mul(mix(1, 0.72, ring.mul(0.6))).mul(scr.mul(0.7).add(0.72)).mul(mix(0.55, 1.08, smoothstep(-0.28, 0.3, mx_fractal_noise_float(xz.mul(vec2(3.4, 6.2)).add(8.8), 4))))
  const dryRough = clamp(mix(0.3, 0.56, dull).add(hair.mul(0.08)).add(patArm.mul(0.1)).sub(0.04), 0.2, 0.75)
  const wet = max(max(water.mul(0.92), bead.mul(0.3)), spill)

  const view = normalize(cameraPosition.sub(p))
  const dents = mx_noise_float(xz.mul(8)).mul(0.0016).add(mx_noise_float(xz.mul(23)).mul(0.0003)).add(hair.mul(0.00001).mul(wet.oneMinus()))
  const beadUp = bead.mul(0.0004)
  const bumped = bumpMap(dents.add(beadUp), float(1))
  const tilted = normalize((bumped as any).add((cameraViewMatrix as any).mul(vec4(spillTilt.x, 0, spillTilt.y, 0)).xyz.mul(spill)))
  m.normalNode = tilted
  const nWorld: any = normalize((tilted as any).transformDirection((cameraViewMatrix as any)))
  const lean = vec2(nWorld.x, nWorld.z)
  const fres = pow(clamp(float(1).sub(max(dot(view, vec3(0, 1, 0)), 0)), 0, 1), 5)

  mirror.uvNode = mirror.uvNode.add(vec2(lean.x.mul(-0.16), lean.y.mul(0.2)))
  const sharp = mirror.level(float(0.6)).rgb
  const soft = mirror.level(mix(2.6, 4.6, dryRough)).rgb
  const wetFace = sharp.mul(fres.mul(0.9).add(0.05)).add(mix(soft, sharp, 0.6).mul(base).mul(0.85))
  const dryFace = soft.mul(base).mul(mix(0.95, 0.6, dull))

  // tea on metal: the thinner the film, the more metal comes through
  const thick = float(1).sub(exp(max(wide.x.sub(0.12), 0).mul(-0.9).mul(mx_fractal_noise_float(xz.mul(21), 3).mul(0.5).add(1)))).toVar()
  const teaTop = mix(tea.strong, tea.pulled, 0.55)
  const stained = mix(vec3(1), vec3(0.72, 0.55, 0.4), film.y.mul(0.55).mul(spill.oneMinus()))

  // light that has come through a full glass lands behind it as a small orange stain
  const caustic = Fn(() => {
    const sum = vec3(0).toVar()
    Loop(6, ({ i }: any) => {
      const g = glasses.element(i)
      const away = normalize(g.xy.sub((light.bulbAt as any).xz))
      const d = xz.sub(g.xy)
      const along = dot(d, away), across = d.x.mul(away.y).sub(d.y.mul(away.x))
      const long = smoothstep(0.012, 0.045, along).mul(smoothstep(0.145, 0.05, along))
      const spread = across.div(along.mul(0.2).add(0.011))
      const band = exp(spread.mul(spread).negate())
      const crease = mx_noise_float(vec2(across.mul(230), along.mul(11)).add(i)).mul(0.3).add(0.7)
      sum.addAssign(vec3(1, 0.36, 0.08).mul(long.mul(band).mul(crease).mul(g.z).mul(g.w)))
    })
    const to = light.bulbAt.sub(p)
    return sum.mul(light.power).div(dot(to, to)).mul(0.42)
  })()

  m.colorNode = mix(base.mul(mix(0.26, 0.46, dull)).mul(stained), teaTop.mul(vec3(0.4, 0.47, 0.6)), spill.mul(thick))
  m.roughnessNode = mix(dryRough, float(0.07), wet)
  m.envNode = vec3(0)
  m.specularIntensityNode = mix(float(3.2), float(1.6), wet)
  // full glasses in the low sun: long shadows, and down the middle of each the light that came through the tea
  const long = Fn(() => {
    const out = vec4(0, 0, 0, 1).toVar()
    If((light.sun as any).greaterThan(0.004), () => {
      Loop(6, ({ i }: any) => {
        const g = glasses.element(i), d = xz.sub(g.xy)
        const along = d.x.mul(-SUN.x).sub(d.y.mul(SUN.z)).div(Math.hypot(SUN.x, SUN.z)), across = d.x.mul(SUN.z).sub(d.y.mul(SUN.x)).div(Math.hypot(SUN.x, SUN.z))
        const reach = smoothstep(0.0, 0.03, along).mul(smoothstep(0.4, 0.2, along)).mul(g.w)
        const wide = along.mul(0.03).add(0.026)
        const shade = smoothstep(wide.add(along.mul(0.03)).add(0.003), wide.sub(0.004), across.abs()).mul(reach)
        const core = across.div(along.mul(0.035).add(0.012))
        out.w.mulAssign(shade.mul(-0.8).add(1))
        out.xyz.addAssign(vec3(1, 0.4, 0.09).mul(exp(core.mul(core).negate())).mul(smoothstep(0.02, 0.05, along)).mul(smoothstep(0.36, 0.08, along)).mul(g.w).mul(g.z).mul(mx_noise_float(vec2(across.mul(190), along.mul(9)).add(i)).mul(0.35).add(0.75)))
      })
      out.xyz.mulAssign(beam(p).mul(base).mul(0.62))
    })
    return out
  })() as any
  const morning = gild(mix(base, teaTop, spill.mul(thick)), mix(dull.mul(-0.2).add(0.34), float(1.1), wet), long.w).add(long.xyz)
  const face = mix(dryFace, wetFace, wet).mul(stained)
  m.emissiveNode = mix(face, face.mul(thick.oneMinus()).mul(vec3(0.9, 0.72, 0.52)).add(sharp.mul(fres.mul(0.9).add(0.045))), spill).add(caustic.mul(wet.mul(-0.35).add(1)).mul(base.mul(1.6))).add(morning).mul(strength)
  void attribute; void normalWorld; void sqrt

  const w = RIGHT - LEFT, dpt = FRONT - BACK
  const group = new THREE.Group()
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w, dpt).rotateX(-Math.PI / 2), m)
  top.position.set((LEFT + RIGHT) / 2, TOP, (FRONT + BACK) / 2)
  top.receiveShadow = true
  mirror.target.rotateX(-Math.PI / 2)
  mirror.target.position.set(0, 0, 0)
  top.add(mirror.target)
  group.add(top)

  // the sheet is folded over a wooden edge and nailed
  const fold = new THREE.MeshStandardNodeMaterial({ metalness: 0.9, roughness: 0.42 })
  fold.colorNode = base.mul(0.9)
  fold.normalNode = bumpMap(mx_noise_float(p.mul(vec3(20, 60, 60))).mul(0.0016), float(1))
  const lip = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, w, 6, 12).rotateZ(Math.PI / 2), fold)
  for (const z of [FRONT, BACK]) { const l = lip.clone(); l.position.set((LEFT + RIGHT) / 2, TOP - 0.0068, z); l.castShadow = l.receiveShadow = true; group.add(l) }
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, dpt), fold)
  skirt.position.set((LEFT + RIGHT) / 2, TOP - 0.043, (FRONT + BACK) / 2)
  skirt.castShadow = true
  group.add(skirt)

  // what steel and glass see when they look down: the same sheet without its mirror
  const plainM = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.8 })
  plainM.colorNode = base.mul(vec3(0.19, 0.21, 0.29))
  const plain = new THREE.Mesh(top.geometry, plainM)
  plain.position.copy(top.position)
  plain.receiveShadow = true
  plain.visible = false
  group.add(plain)
  return { group, top, plain, add, step, standing, wetness, strength, h, mirror, clear() { h.fill(0); stain.fill(0); half.fill(0); map.needsUpdate = true } }
}
export type Zinc = Awaited<ReturnType<typeof zinc>>
