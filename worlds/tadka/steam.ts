// Steam and smoke: a small fluid of its own, centimetre cells, stirred by heat and lit by the sun through the grille.
import * as THREE from 'three/webgpu'
import {
  cameraPosition, dot, exp, float, Fn, If, instanceIndex, interleavedGradientNoise, ivec3, Loop, max, min, mix, normalize, pass, perspectiveDepthToViewZ, positionWorld,
  screenCoordinate, screenSize, screenUV, texture3D, textureStore, uniform, uniformArray, uvec3, vec2, vec3, vec4, cameraNear, cameraFar, cameraViewMatrix, pow, step, cross, floor, fract, length, textureSize,
} from 'three/tsl'
import type { Buffers } from '@core/stage'
import { SUN } from './dims'
import { smoothstep, sunThrough, u, worley } from './optics'

const NX = 64, NY = 56, NZ = 40
const CELL = 0.0105
const MIN = new THREE.Vector3(-0.44, -0.02, -0.235)
const DIM = new THREE.Vector3(NX, NY, NZ).multiplyScalar(CELL)
const TOTAL = NX * NY * NZ
const JACOBI = 5
export const PUFFS = 8
const store = textureStore as (...a: any[]) => any

function volume() {
  const t = new THREE.Storage3DTexture(NX, NY, NZ)
  t.type = THREE.HalfFloatType
  t.format = THREE.RGBAFormat
  t.generateMipmaps = false
  t.minFilter = t.magFilter = THREE.LinearFilter
  return t
}

export interface Steam {
  /** Give to `stage({ hdr })`. */
  hdr(color: any, g: Buffers): any
  /** World position, radius, steam and smoke per second, heat, upward speed. Lasts one frame. */
  puff(at: THREE.Vector3, radius: number, steam: number, smoke: number, heat: number, up?: number): void
  attach(camera: THREE.Camera): void
  update(renderer: THREE.WebGPURenderer, dt: number): void
  /** Roughly how much is in the air. */
  readonly amount: number
  /** Everything thinner, for the quiet after. */
  clear: { value: number }
  /** What the cloud is drawn in. */
  box: THREE.Mesh
  /** Steam against your own face, 0..1. */
  veil: { value: number }
}

export function steam(): Steam {
  const V0 = volume(), V1 = volume(), P0 = volume(), P1 = volume(), D0 = volume(), D1 = volume()
  const uDt = uniform(1 / 60), clear = uniform(0), uT = uniform(0), veil = uniform(0)
  const where = Array.from({ length: PUFFS }, () => new THREE.Vector4(0, -9, 0, 0.01)), what = Array.from({ length: PUFFS }, () => new THREE.Vector4())
  const uWhere: any = uniformArray(where), uWhat: any = uniformArray(what)
  const size = vec3(NX, NY, NZ)

  const cellOf = () => uvec3(instanceIndex.mod(NX), instanceIndex.div(NX).mod(NY), instanceIndex.div(NX * NY))
  const at = (t: THREE.Texture, c: any) => (texture3D(t, c.add(0.5).div(size)) as any).level(0)
  const world = (c: any) => c.add(0.5).mul(CELL).add(vec3(MIN.x, MIN.y, MIN.z))

  const stir = Fn(() => {
    const id = cellOf(), c = vec3(id).toVar()
    const v = at(V0, c).xyz
    const back = c.sub(v.mul(uDt).div(CELL))
    const n = at(V0, back).xyz.toVar()
    const d = at(D0, c)
    // Warm wet air rises and pulls the cool air in under it.
    n.y.addAssign(d.b.mul(0.75).add(d.r.mul(0.12)).mul(uDt))
    // What the grid is too coarse to keep: small curls, only where there is something to curl.
    const p = world(c).mul(38)
    const w = uT.mul(1.7)
    const curl = vec3(p.y.add(w).sin().sub(p.z.mul(1.3).sub(w).cos()), p.z.add(w.mul(1.2)).sin().sub(p.x.mul(1.2).add(w).cos()).mul(0.35), p.x.sub(w).sin().sub(p.y.mul(1.4).sub(w.mul(1.4)).cos()))
    n.addAssign(curl.mul(d.b.add(d.r).min(1)).mul(uDt).mul(0.52))
    Loop(PUFFS, ({ i }: any) => {
      const a = uWhere.element(i), b = uWhat.element(i)
      const k = exp(world(c).sub(a.xyz).length().div(a.w).pow(2).negate())
      n.y.addAssign(b.w.mul(k).mul(uDt).mul(9))
    })
    // The hood fan draws gently, up and to the right.
    n.addAssign(vec3(0.02, 0.035, -0.006).mul(uDt))
    const wall = step(0.5, c.x).mul(step(c.x, NX - 1.5)).mul(step(0.5, c.z)).mul(step(c.z, NZ - 1.5))
    store(V1, id, vec4(n.mul(float(1).sub(uDt.mul(0.55))).clamp(-1.3, 1.3).mul(wall), 1))
  })().compute(TOTAL)

  const relax = (from: THREE.Storage3DTexture, to: THREE.Storage3DTexture, first: boolean) => Fn(() => {
    const id = cellOf(), c = vec3(id).toVar()
    const X = vec3(1, 0, 0), Y = vec3(0, 1, 0), Z = vec3(0, 0, 1)
    const div = at(V1, c.add(X)).x.sub(at(V1, c.sub(X)).x).add(at(V1, c.add(Y)).y.sub(at(V1, c.sub(Y)).y)).add(at(V1, c.add(Z)).z.sub(at(V1, c.sub(Z)).z)).mul(0.5)
    const b = first ? div : at(from, c).y
    const s = at(from, c.add(X)).x.add(at(from, c.sub(X)).x).add(at(from, c.add(Y)).x).add(at(from, c.sub(Y)).x).add(at(from, c.add(Z)).x).add(at(from, c.sub(Z)).x)
    const open = step(c.y, NY - 1.5)
    store(to, id, vec4(s.sub(b).div(6).mul(open), b, 0, 1))
  })().compute(TOTAL)
  const first = relax(P0, P1, true), even = relax(P1, P0, false), odd = relax(P0, P1, false)

  const settle = Fn(() => {
    const id = cellOf(), c = vec3(id).toVar()
    const X = vec3(1, 0, 0), Y = vec3(0, 1, 0), Z = vec3(0, 0, 1)
    const g = vec3(at(P0, c.add(X)).x.sub(at(P0, c.sub(X)).x), at(P0, c.add(Y)).x.sub(at(P0, c.sub(Y)).x), at(P0, c.add(Z)).x.sub(at(P0, c.sub(Z)).x)).mul(0.5)
    store(V0, id, vec4(at(V1, c).xyz.sub(g), 1))
  })().compute(TOTAL)

  const drift = Fn(() => {
    const id = cellOf(), c = vec3(id).toVar()
    const back = c.sub(at(V0, c).xyz.mul(uDt).div(CELL))
    store(D1, id, at(D0, back))
  })().compute(TOTAL)

  const feed = Fn(() => {
    const id = cellOf(), c = vec3(id).toVar()
    const d = at(D1, c).toVar()
    Loop(PUFFS, ({ i }: any) => {
      const a = uWhere.element(i), b = uWhat.element(i)
      const k = exp(world(c).sub(a.xyz).length().div(a.w).pow(2).negate()).mul(uDt)
      d.x.addAssign(b.x.mul(k)); d.y.addAssign(b.y.mul(k)); d.z.addAssign(b.z.mul(k))
    })
    // Steam dries into the air, smoke only thins.
    const top = smoothstep(float(NY).mul(0.62), float(NY - 1), c.y).mul(3.2)
    const side = max(smoothstep(6, 0, c.x), smoothstep(NX - 7, NX - 1, c.x)).add(smoothstep(4, 0, c.z)).add(smoothstep(NZ - 5, NZ - 1, c.z)).mul(2.2)
    const s = d.x.mul(exp(uDt.mul(float(0.62).add(top).add(side).add(clear).add(smoothstep(0.12, 0, d.x).mul(0.9))).negate()))
    const k = d.y.mul(exp(uDt.mul(float(0.2).add(top).add(side).add(clear.mul(0.6))).negate()))
    const heat = d.z.mul(exp(uDt.mul(1.15).negate()))
    // Sunlight walks one cell further through the cloud every frame.
    const dir = vec3(SUN.x, SUN.y, SUN.z)
    const up = at(D1, c.add(dir.mul(1.4)))
    const inside = c.add(dir.mul(1.4)).div(size)
    const edge = step(0.0, min(inside.x, inside.z)).mul(step(max(inside.x, max(inside.y, inside.z)), 1))
    const l = mix(float(1), up.w, edge).mul(exp(up.x.mul(0.34).add(up.y.mul(0.5)).negate()))
    store(D0, id, vec4(s.clamp(0, 9), k.clamp(0, 6), heat.clamp(0, 5), l))
  })().compute(TOTAL)

  // A little tiling noise breaks the centimetre cells into wisps.
  const G = 32
  const grain = new Uint8Array(G * G * G)
  {
    let rnd = 1
    const next = () => { rnd = (Math.imul(rnd, 1103515245) + 12345) & 0x7fffffff; return rnd / 0x7fffffff }
    const lattice = [4, 8, 16].map((n) => ({ n, v: Float32Array.from({ length: n * n * n }, next) }))
    for (let z = 0, k = 0; z < G; z++) for (let y = 0; y < G; y++) for (let x = 0; x < G; x++, k++) {
      let s = 0, w = 0.58
      for (const { n, v } of lattice) {
        const f = (a: number) => { const t = (a / G) * n, i = Math.floor(t), r = t - i; return [i % n, (i + 1) % n, r * r * (3 - 2 * r)] }
        const [x0, x1, fx] = f(x), [y0, y1, fy] = f(y), [z0, z1, fz] = f(z)
        const g = (a: number, b: number, c: number) => v[(c * n + b) * n + a]
        const l = (a: number, b: number, t: number) => a + (b - a) * t
        s += w * l(l(l(g(x0, y0, z0), g(x1, y0, z0), fx), l(g(x0, y1, z0), g(x1, y1, z0), fx), fy), l(l(g(x0, y0, z1), g(x1, y0, z1), fx), l(g(x0, y1, z1), g(x1, y1, z1), fx), fy), fz)
        w *= 0.5
      }
      grain[k] = s * 255
    }
  }
  const grainTex = new THREE.Data3DTexture(grain, G, G, G)
  grainTex.format = THREE.RedFormat
  grainTex.minFilter = grainTex.magFilter = THREE.LinearFilter
  grainTex.wrapS = grainTex.wrapT = grainTex.wrapR = THREE.RepeatWrapping
  grainTex.unpackAlignment = 1
  grainTex.needsUpdate = true

  const scene = new THREE.Scene()
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.NoBlending })
  const box = new THREE.Mesh(new THREE.BoxGeometry(DIM.x, DIM.y, DIM.z), mat)
  box.position.copy(MIN).addScaledVector(DIM, 0.5)
  box.frustumCulled = false
  scene.add(box)
  let camera: THREE.Camera = new THREE.PerspectiveCamera()
  let amount = 0
  let time = 0

  const march = (depth: any) => Fn(() => {
    const o = cameraPosition, d = normalize(positionWorld.sub(cameraPosition)).toVar()
    const lo = vec3(MIN.x, MIN.y, MIN.z).sub(o).div(d), hi = vec3(MIN.x + DIM.x, MIN.y + DIM.y, MIN.z + DIM.z).sub(o).div(d)
    const near = min(lo, hi), far = max(lo, hi)
    const z = perspectiveDepthToViewZ(depth.sample(screenUV).r, cameraNear, cameraFar)
    const ahead = cameraViewMatrix.mul(vec4(d, 0)).z.negate()
    const a = max(max(near.x, near.y), max(near.z, 0.02)).toVar()
    const b = min(min(far.x, min(far.y, far.z)), z.negate().div(ahead)).toVar()
    const steps = 30
    const h = b.sub(a).max(0).div(steps).toVar()
    const s = a.add(h.mul(interleavedGradientNoise(screenCoordinate.xy))).toVar()
    const sum = vec3(0).toVar(), clearness = float(1).toVar()
    const c = dot(d, vec3(SUN.x, SUN.y, SUN.z))
    // Looking into the light, steam burns; with the light behind you it is barely there.
    const hg = (g: number) => float((1 - g * g) * 0.0796).div(pow(float(1 + g * g).sub(c.mul(2 * g)), 1.5))
    const phase = hg(0.62).mul(0.72).add(hg(-0.18).mul(0.28)).toVar()
    Loop(steps, () => {
      const p = o.add(d.mul(s)).toVar()
      const q = p.sub(vec3(MIN.x, MIN.y, MIN.z)).div(vec3(DIM.x, DIM.y, DIM.z))
      const v = (texture3D(D0, q) as any).level(0).toVar()
      // Most of the kitchen is clear air, and clear air costs one look.
      If(v.x.add(v.y).greaterThan(0.004), () => {
        const g = (texture3D(grainTex, p.mul(9.5).sub(vec3(0, uT.mul(0.55), 0))) as any).level(0).r.mul(0.62).add((texture3D(grainTex, p.mul(23).sub(vec3(uT.mul(0.1), uT.mul(1.1), 0))) as any).level(0).r.mul(0.38))
        const tear = smoothstep(0.14, 0.86, g.add(v.x.add(v.y).mul(0.22)))
        const wet = v.x.mul(tear).mul(11).toVar(), smoke = v.y.mul(tear.mul(0.7).add(0.3)).mul(8).toVar()
        const sigma = wet.add(smoke)
        const sun = sunThrough(p).mul(v.w).mul(u.sun)
        const key = u.sunColor.mul(sun).mul(phase).mul(24)
        // The window fills it too, and what is behind another billow gets less of that.
        const fill = vec3(0.8, 0.72, 0.62).mul(smoothstep(0.24, -0.3, p.z).mul(0.55).add(0.18)).mul(v.w.mul(0.75).add(0.25)).add(vec3(0.05, 0.13, 0.5).mul(u.flame).mul(exp(p.sub(vec3(0, 0.03, 0)).length().mul(-22))))
        const light = key.add(fill)
        const col = light.mul(wet).add(light.mul(vec3(0.5, 0.55, 0.64)).mul(smoke))
        const t = exp(sigma.mul(h).negate())
        sum.addAssign(col.div(sigma.add(1e-4)).mul(float(1).sub(t)).mul(clearness))
        clearness.mulAssign(t)
      })
      s.addAssign(h)
    })
    return vec4(sum, float(1).sub(clearness))
  })()

  const round = [stir, first, ...Array.from({ length: JACOBI * 2 - 1 }, (_, i) => (i % 2 ? odd : even)), settle, drift, feed]
  let shot: any = null
  const api: Steam = {
    clear, veil, box,
    get amount() { return amount },
    attach(c) { camera = c; if (shot) shot.camera = c },
    hdr(color, g) {
      const m = march(g.depth)
      mat.colorNode = m.rgb
      mat.opacityNode = m.a
      shot = pass(scene, camera, { depthBuffer: false })
      shot.setResolutionScale(0.42)
      const cloud = shot.getTextureNode()
      // The cloud is drawn small. Blown up plainly it leaves a saw along the edge of whatever stands in it, so every pixel
      // listens to the neighbours that lie as far away as itself.
      const seen: any = Fn(() => {
        const size: any = vec2(textureSize(cloud, 0) as any), st = screenUV.mul(size).sub(0.5), i = floor(st), f = fract(st)
        const mine = g.viewZ.negate().toVar(), sum = vec4(0).toVar(), all = float(0).toVar()
        for (let k = 0; k < 4; k++) {
          const o = vec2(k & 1, k >> 1), at = i.add(o).add(0.5).div(size).toVar()
          const other = perspectiveDepthToViewZ((g.depth.sample(at) as any).r, cameraNear, cameraFar).negate()
          const w = mix(f.x.oneMinus(), f.x, o.x).mul(mix(f.y.oneMinus(), f.y, o.y)).add(0.02).mul(exp(other.sub(mine).abs().div(mine).mul(-24))).add(1e-5)
          sum.addAssign((cloud.sample(at) as any).mul(w)); all.addAssign(w)
        }
        const c = sum.div(all).toVar()
        return color.rgb.mul(float(1).sub(c.a)).add(c.rgb)
      })()
      // The cloud has come up to your face. What is near you still shows through it, the wall behind does not, and the
      // window stands behind it all: every billow is a rounded thing, bright on the side that looks up at the light.
      return Fn(() => {
        const out = vec3(seen).toVar()
        If(veil.greaterThan(0.004), () => {
          const shape: any = screenSize.x.div(screenSize.y), at = screenUV.mul(vec2(shape, 1)).mul(max(float(0.95), float(0.62).div(shape))).add(vec2(uT.mul(0.03), uT.mul(0.34)))
          const slow = (texture3D(grainTex, vec3(at.mul(0.75), uT.mul(0.05))) as any).level(0).r.toVar()
          const rolled = at.add(vec2(slow.mul(0.34), slow.mul(-0.2))).toVar()
          const heap = (q: any) => worley(vec3(q.mul(3.1), uT.mul(0.25))).mul(0.62).add(worley(vec3(q.mul(7.7).add(vec2(0, uT.mul(0.5))), uT.mul(0.4).add(2.5))).mul(0.26)).oneMinus()
          const here = heap(rolled).toVar(), above = heap(rolled.add(vec2(-0.012, -0.03)))
          // It comes up from the pot, so the middle fills first.
          const reach = length(screenUV.sub(vec2(0.5, 0.62)).mul(vec2(1, 0.8))).mul(0.42)
          const body = slow.mul(0.72).add(here.mul(0.28)).toVar(), edge = mix(float(0.62), float(0.13), veil).add(reach.mul(veil.oneMinus()))
          const thick = smoothstep(edge, edge.add(0.34), body).mul(smoothstep(0, 0.5, veil))
          const away = smoothstep(0.28, 1, g.viewZ.negate()).mul(0.86).add(0.14)
          const face = float(1).sub(exp(thick.mul(away).mul(veil.mul(2.2).add(1)).negate()))
          const high = float(1).sub(screenUV.y), sunny = smoothstep(-0.03, 0.11, here.sub(above))
          const lit = sunny.mul(0.6).add(high.mul(high).mul(0.45)).add(smoothstep(0.75, 0.3, body).mul(0.16)).clamp(0, 1)
          out.assign(mix(seen, mix(vec3(1.05, 0.84, 0.64), vec3(5, 4, 2.9), lit), face))
        })
        return vec4(out, color.a)
      })()
    },
    puff(p, radius, wet, smoke, heat, up = 0) {
      let slot = -1
      for (let i = 0; i < PUFFS; i++) if (what[i].x === 0 && what[i].y === 0 && what[i].z === 0 && what[i].w === 0) { slot = i; break }
      if (slot < 0) return
      where[slot].set(p.x, p.y, p.z, radius)
      what[slot].set(wet, smoke, heat, up)
      amount = Math.min(4, amount + (wet + smoke + heat * 0.2) * uDt.value)
    },
    update(renderer, dt) {
      uDt.value = Math.min(dt, 1 / 40)
      time += dt
      uT.value = time
      if (amount > 0.0005) {
        renderer.compute(round)
      }
      box.visible = amount > 0.0005
      amount *= Math.exp(-dt * 0.22)
      for (const w of what) w.set(0, 0, 0, 0)
    },
  }
  void [ivec3, cross]
  return api
}
