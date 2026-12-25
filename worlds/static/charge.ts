import * as THREE from 'three/webgpu'
import { clamp as nclamp, dot, exp, float, Fn, If, length, max, smoothstep, texture, uniform, uv, vec2, vec4 } from 'three/tsl'
import { clamp } from '@core/feel'
import type { Stage } from '@core/stage'
import { bumps } from './noise'
import { HX, HY } from './place'

const NX = 96
const NY = 72
/** Coarse copy that the hairs and the dust in the air feel: 12 by 9 patches of glass. */
export const CX = 12
export const CY = 9
const STEP = 8

/** Charge lying on the glass, and the dust it holds there. Metres from the middle of the glass, y up. */
export interface Charge {
  tex: any
  dust: any
  /** What rubbing woke behind the glass: the flash under the skin, the afterglow, the shimmer of a long rub, and how lately any of it was there. */
  light: any
  /** 0..1, everything added up. */
  total: number
  /** How much there is right here, and how sharply it changes. */
  at(x: number, y: number): number
  slope(x: number, y: number): number
  /** The pull at a point in front of the glass. Returned vector is reused. Points toward the glass where there is charge. */
  pull(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3
  /** Skin on the glass: takes what is under it, returns how much went this frame. */
  drain(x: number, y: number, radius: number, rate: number, dt: number): number
  /** Skin near the glass, or a spark: takes some from around a point. */
  sip(x: number, y: number, radius: number, amount: number): number
  /** The fingertip as a cloth. `light` is how brightly the phosphor behind it answers, `rubbed` how much of it stays awake. */
  wipe(x0: number, y0: number, x1: number, y1: number, radius: number, press: number, light: number, rubbed: number): void
  /** There is still light in the trail. */
  readonly alight: boolean
  /** A grain has landed. */
  settle(x: number, y: number, amount: number): void
  step(dt: number, voltage: number): void
}

export function charge(st: Stage): Charge {
  const q = new Float32Array(NX * NY).fill(0.9)
  const coarse = new Float32Array(CX * CY)
  const data = new Uint8Array(NX * NY * 4)
  const map = new THREE.DataTexture(data, NX, NY)
  map.minFilter = map.magFilter = THREE.LinearFilter
  // v runs down the glass, like the picture
  const cellX = (HX * 2) / NX
  const cellY = (HY * 2) / NY
  const col = (x: number) => ((x + HX) / (HX * 2)) * NX - 0.5
  const row = (y: number) => ((HY - y) / (HY * 2)) * NY - 0.5
  let sum = 0.9

  // --- dust lives on the GPU because a fingertip leaves edges finer than a millimetre
  const size: [number, number] = [896, 672]
  const make = (w = size[0], h = size[1]) => {
    const rt = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false })
    rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter
    return rt
  }
  const sheets = [make(), make()]
  const old = texture(sheets[0].texture)
  const dust: any = texture(sheets[0].texture)
  const u = { a: uniform(new THREE.Vector2(9, 9)), b: uniform(new THREE.Vector2(9, 9)), r: uniform(0.006), press: uniform(0), first: uniform(1), drop: uniform(new THREE.Vector4(9, 9, 0, 0)), light: uniform(0), rubbed: uniform(0), keep: uniform(new THREE.Vector4(1, 1, 1, 1)), lose: uniform(new THREE.Vector4()) }
  const wash = new THREE.NodeMaterial()
  wash.fragmentNode = Fn(() => {
    const at: any = uv().sub(0.5).mul(vec2(HX * 2, -HY * 2))
    const kept: any = old.sample(uv()).toVar()
    If(u.first.greaterThan(0.5), () => {
      // years of it: thick under the top edge and in the corners, thinner where a sleeve once wiped it in an arc
      const e = vec2(at.x.div(HX), at.y.div(HY)).abs()
      const corner = smoothstep(0.75, 1.25, length(e))
      const cloud: any = bumps(at.mul(18)).mul(0.5).add(0.5)
      const fine: any = bumps(at.mul(140), 'g').mul(0.5).add(0.5)
      const arc = length(at.sub(vec2(0.07, -0.33)))
      const wiped = smoothstep(0.225, 0.24, arc).mul(smoothstep(0.335, 0.315, arc)).mul(smoothstep(0.19, 0.12, at.x)).mul(smoothstep(-0.13, -0.05, at.x))
      const streak: any = bumps(vec2(arc.mul(900), 3), 'b').mul(0.5).add(0.5)
      const start: any = nclamp(cloud.mul(0.35).add(fine.mul(0.16)).add(corner.mul(0.38)).add(0.34).mul(float(1).sub(wiped.mul(streak.mul(0.35).add(0.4)))), 0, 1)
      kept.assign(vec4(start, wiped.mul(0.12), 0, 0))
    })

    const ab = u.b.sub(u.a)
    const k = nclamp(dot(at.sub(u.a), ab).div(dot(ab, ab).max(1e-9)), 0, 1)
    const from = at.sub(u.a.add(ab.mul(k)))
    const near = length(from)
    const out: any = vec4(kept.rgb, 1).toVar()
    // all of this only happens under the finger, and the rest of the pane is left as it was
    If(near.lessThan(u.r.mul(2)).and(u.press.greaterThan(0)), () => {
      // the ridges of a finger do not clean evenly
      const along = ab.div(length(ab).max(1e-6))
      const across = from.x.mul(along.y).sub(from.y.mul(along.x))
      const ridge: any = bumps(vec2(across.mul(1900), 7.3), 'b', 0).mul(0.5).add(0.5)
      const d = near.add(bumps(at.mul(700), 'a', 0).mul(0.0006))
      const under = smoothstep(u.r.mul(1.08), u.r.mul(0.62), d).mul(u.press)
      const clean = under.mul(ridge.mul(0.22).add(0.8))
      // what it pushes aside lies in crumbs, not in a line
      const aside: any = d.add(bumps(at.mul(310), 'g', 0).mul(0.0013)).sub(u.r.mul(1.2)).div(u.r.mul(0.3))
      const crumbs: any = smoothstep(0.02, 0.36, bumps(at.mul(640), 'r', 0)).mul(smoothstep(-0.25, 0.15, bumps(at.mul(120), 'b', 0)))
      const rim = exp(aside.mul(aside).negate()).mul(u.press).mul(crumbs.mul(0.9).add(0.04))
      const heap: any = max(kept.b.mul(under.oneMinus()), rim.mul(kept.r))
      out.assign(vec4(kept.r.mul(clean.oneMinus()), nclamp(kept.g.add(under.mul(0.05)), 0, 0.5), heap, 1))
    })
    const drop = smoothstep(0.0011, 0.0003, length(at.sub(u.drop.xy))).mul(u.drop.z)
    return vec4(nclamp(out.r.add(drop), 0, 1), out.gba)
  })()

  // --- the light needs no such edges, only a memory
  const glows = [make(512, 388), make(512, 388)]
  const ash = texture(glows[0].texture)
  const light: any = texture(glows[0].texture)
  const burn = new THREE.NodeMaterial()
  burn.fragmentNode = Fn(() => {
    const at: any = uv().sub(0.5).mul(vec2(HX * 2, -HY * 2))
    const kept: any = ash.sample(uv()).mul(u.keep).sub(u.lose).max(0)
    const ab = u.b.sub(u.a)
    const d = length(at.sub(u.a.add(ab.mul(nclamp(dot(at.sub(u.a), ab).div(dot(ab, ab).max(1e-9)), 0, 1))))).div(u.r)
    const bell = (wide: number): any => exp((d as any).div(wide).pow(2).negate())
    return max(kept, vec4(bell(0.27).mul(u.light), bell(0.42).mul(u.light), bell(1.5).mul(u.rubbed), smoothstep(2.3, 1.2, d).mul(u.light.greaterThan(0.01).select(1, 0))))
  })()
  const quad2 = new THREE.QuadMesh(burn)
  let turn2 = 0
  const quad = new THREE.QuadMesh(wash)
  let turn = 0
  function launder() {
    const { renderer } = st
    const before = renderer.getRenderTarget()
    old.value = sheets[turn].texture
    turn = 1 - turn
    renderer.setRenderTarget(sheets[turn])
    quad.render(renderer)
    renderer.setRenderTarget(before)
    dust.value = sheets[turn].texture
    u.first.value = 0
  }
  function smoulder() {
    const { renderer } = st
    const before = renderer.getRenderTarget()
    ash.value = glows[turn2].texture
    turn2 = 1 - turn2
    renderer.setRenderTarget(glows[turn2])
    quad2.render(renderer)
    renderer.setRenderTarget(before)
    light.value = glows[turn2].texture
  }
  let dirty = true
  let embers = 0

  const me: Charge = {
    tex: texture(map), dust, light, total: 0.9,
    get alight() { return embers > 0 },
    at(x, y) {
      const cx = clamp(col(x), 0, NX - 1.001)
      const cy = clamp(row(y), 0, NY - 1.001)
      const i = cx | 0
      const j = cy | 0
      const fx = cx - i
      const fy = cy - j
      const k = j * NX + i
      return (q[k] * (1 - fx) + q[k + 1] * fx) * (1 - fy) + (q[k + NX] * (1 - fx) + q[k + NX + 1] * fx) * fy
    },
    slope(x, y) {
      const h = 0.006
      return Math.hypot(me.at(x + h, y) - me.at(x - h, y), me.at(x, y + h) - me.at(x, y - h))
    },
    pull(x, y, z, out) {
      out.set(0, 0, 0)
      const w = (HX * 2) / CX
      const h = (HY * 2) / CY
      const near = 0.0004 + z * z
      for (let j = 0; j < CY; j++) {
        const dy = HY - (j + 0.5) * h - y
        for (let i = 0; i < CX; i++) {
          const c = coarse[j * CX + i]
          if (c < 0.01) continue
          const dx = (i + 0.5) * w - HX - x
          const r2 = dx * dx + dy * dy + near
          const f = c / (r2 * Math.sqrt(r2))
          out.x += dx * f
          out.y += dy * f
          out.z -= z * f
        }
      }
      // scaled so that a charged glass touching you is about 1
      return out.multiplyScalar((w * h) / 6.283)
    },
    drain(x, y, radius, rate, dt) {
      let got = 0
      const reach = radius * 2.6
      const i0 = Math.max(0, Math.floor(col(x - reach)))
      const i1 = Math.min(NX - 1, Math.ceil(col(x + reach)))
      const j0 = Math.max(0, Math.floor(row(y + reach)))
      const j1 = Math.min(NY - 1, Math.ceil(row(y - reach)))
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5) * cellX - HX - x
        const dy = HY - (j + 0.5) * cellY - y
        const d = Math.hypot(dx, dy)
        // under the skin it goes at once, and the glass just around it creeps in after it
        const k = d < radius ? 1 : Math.exp(-((d - radius) / (radius * 0.55))) * 0.22
        const n = j * NX + i
        const take = q[n] * (1 - Math.exp(-rate * k * dt))
        q[n] -= take
        got += take
      }
      return got / 12
    },
    sip(x, y, radius, amount) {
      let got = 0
      for (let j = Math.max(0, Math.floor(row(y + radius * 2))); j <= Math.min(NY - 1, Math.ceil(row(y - radius * 2))); j++) {
        for (let i = Math.max(0, Math.floor(col(x - radius * 2))); i <= Math.min(NX - 1, Math.ceil(col(x + radius * 2))); i++) {
          const dx = (i + 0.5) * cellX - HX - x
          const dy = HY - (j + 0.5) * cellY - y
          const k = Math.exp(-(dx * dx + dy * dy) / (radius * radius))
          const n = j * NX + i
          const take = q[n] * clamp(amount * k)
          q[n] -= take
          got += take
        }
      }
      return got / 12
    },
    wipe(x0, y0, x1, y1, radius, press, bright, rubbed) {
      u.a.value.set(x0, y0)
      u.b.value.set(x1, y1)
      u.r.value = radius
      u.press.value = press
      u.light.value = bright
      u.rubbed.value = rubbed
      if (bright > 0.01) embers = Math.max(embers, 3.6 + 2.4 * rubbed)
      dirty = true
    },
    settle(x, y, amount) {
      u.drop.value.set(x, y, amount, 0)
      dirty = true
    },
    step(dt, voltage) {
      // The tube lays charge down while it runs, from the middle outward. Off, it leaks away too slowly to notice.
      const fill = voltage > 0.02 ? 1 - Math.exp(-dt * 0.55 * voltage) : 0
      const leak = Math.exp(-dt / 420)
      sum = 0
      coarse.fill(0)
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const n = j * NX + i
        if (fill) q[n] += (1 - q[n]) * fill
        q[n] *= leak
        sum += q[n]
        coarse[((j / STEP) | 0) * CX + ((i / STEP) | 0)] += q[n]
        const o = n * 4
        data[o] = q[n] * 255
      }
      for (let i = 0; i < coarse.length; i++) coarse[i] /= STEP * STEP
      me.total = sum / (NX * NY)
      map.needsUpdate = true
      if (embers > 0 || u.first.value) {
        // most of it is gone in a blink, and what is left takes two seconds
        embers -= dt
        u.keep.value.set(Math.exp(-dt / 0.25), Math.exp(-dt / 1.5), Math.exp(-dt / 3), 1)
        u.lose.value.set(dt * 0.01, dt * 0.05, dt * 0.05, dt / 3.2)
        smoulder()
      }
      if (dirty || u.first.value) {
        launder()
        dirty = false
        u.press.value = 0
        u.drop.value.z = 0
      }
      u.light.value = u.rubbed.value = 0
    },
  }
  return me
}
