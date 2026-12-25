import * as THREE from 'three/webgpu'
import { maps } from '@core/assets'
import { clamp, damp, random, smooth, wander } from '@core/feel'
import type { Stage } from '@core/stage'
import { hem, SCALLOP, SCALLOPS } from './curtain'
import { bar, block, Kit, tube } from './kit'
import { U } from './mood'
import { P } from './place'
import { dot, float, Fn, fract, max, mix, mx_noise_float, normalize, normalLocal, normalMap, positionWorld, smoothstep, texture, uniform, uniformArray, uv, vec2, vec3 } from './tsl'
import { drop } from './waves'

const NX = 78, NZ = 16
const TOP_Y = 2.92, TOP_Z = P.wallZ - 0.02, BAR_Y = 2.23, BAR_Z = P.edgeZ + 0.012
/** Three loose bays between the arms, each with a belly where water collects. */
const ARMS = [P.awnL, P.awnL + 1.68, P.awnL + 3.44, P.awnR]
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export interface Belly { x0: number; x1: number; /** litres */ water: number; sag: number; v: number; want: number }

/**
 * Old canvas. It is a skin under tension: rain loads it, it sags, the sag holds more rain. Push it from below and all
 * of that has to go somewhere, which is over the front edge.
 */
export async function canopy(st: Stage) {
  const weave = await maps('rough_linen', { repeat: 1 })
  const group = new THREE.Group()
  const bellies: Belly[] = [0, 1, 2].map((i) => ({ x0: ARMS[i], x1: ARMS[i + 1], water: [1.6, 3.4, 2.2][i], sag: 0.1, v: 0, want: 0.1 }))

  // --- cloth: a small wave grid on top of the slow sag
  const cloth = new THREE.PlaneGeometry(1, 1, NX, NZ)
  const pos = cloth.attributes.position as THREE.BufferAttribute, nor = cloth.attributes.normal as THREE.BufferAttribute
  pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage)
  const W = NX + 1, H = NZ + 1
  const h = new Float32Array(W * H), hv = new Float32Array(W * H), tight = new Float32Array(W * H), y = new Float32Array(W * H)
  const r = random('canopy')
  const xs = new Float32Array(W), zs = new Float32Array(H)
  for (let i = 0; i < W; i++) xs[i] = P.awnL + ((P.awnR - P.awnL) * i) / NX
  for (let j = 0; j < H; j++) zs[j] = TOP_Z + ((BAR_Z - TOP_Z) * j) / NZ
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let t = 1
    if (j === 0 || j === NZ) t = 0
    for (const a of ARMS) t = Math.min(t, smooth(Math.abs(xs[i] - a), 0.0, 0.16) * 0.85 + 0.15)
    tight[j * W + i] = t
  }
  const uvs = cloth.attributes.uv as THREE.BufferAttribute
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) uvs.setXY(j * W + i, xs[i], j / NZ)
  const wrinkle = Float32Array.from(h, () => r.range(-1, 1))

  const pools = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()]
  const uPool = uniformArray(pools, 'vec4'), uPoke = uniform(new THREE.Vector3())

  const stripe = Fn(([x]: any) => {
    const k = x.sub(P.awnL).div(SCALLOP).toVar()
    const even = smoothstep(0.02, 0.05, fract(k.mul(0.5))).mul(smoothstep(0.52, 0.49, fract(k.mul(0.5))))
    return mix(vec3(0.035, 0.085, 0.062), vec3(0.6, 0.52, 0.38), even)
  })
  const dye = Fn(([x, v]: any) => {
    const a = mx_noise_float(vec2(x.mul(2.1), v.mul(3))).mul(0.5).add(mx_noise_float(vec2(x.mul(8), v.mul(9))).mul(0.3))
    const mould = smoothstep(0.1, 0.55, mx_noise_float(vec2(x.mul(5), v.mul(7).add(20))).add(v.mul(0.35)).sub(0.05)).mul(0.45)
    return stripe(x).mul(a.mul(0.3).add(0.95)).mul(mix(vec3(1), vec3(0.42, 0.4, 0.3), mould))
  })

  /** Light coming down through the weave. Wet canvas lets more of it past, standing water gathers it into moving nets. */
  const through = Fn(([x, v]: any) => {
    const p = positionWorld
    const to = U.lampP.element(0).xyz.sub(p)
    const d2 = dot(to, to)
    // The lamp is low and in front, so every dip and every push shows: what leans toward it glows, what leans away goes dark.
    const lean = max(dot(normalize(normalLocal), to.div(d2.sqrt())), 0)
    const lamp = U.lampC.element(0).xyz.mul(1.6).div(d2).mul(lean.mul(0.74).add(0.03))
    const sky = vec3(U.sky).mul(normalLocal.y.mul(1.25))
    // cloth pulled up on a hand goes into rays around it
    const from = p.xz.sub(uPoke.xy), far = from.length().max(0.001), round = from.div(far).mul(2.6)
    const rays = mx_noise_float(vec3(round, 3.1)).add(mx_noise_float(vec3(round.mul(2.3), 8.7)).mul(0.6)).mul(smoothstep(0.03, 0.11, far)).mul(far.mul(-4.2).exp()).mul(uPoke.z)
    const net = vec3(0).toVar()
    const wet = float(0).toVar()
    for (let i = 0; i < 3; i++) {
      const b = uPool.element(i)
      const q = vec2(p.x.sub(b.x).div(b.z), p.z.sub(b.y).div(0.42)).length()
      const inside = smoothstep(1.05, 0.7, q.add(mx_noise_float(vec2(p.x.mul(5), p.z.mul(5))).mul(0.12))).mul(b.w)
      wet.assign(max(wet, inside))
    }
    const t = st.uTime
    const w1 = mx_noise_float(vec3(p.x.mul(19), p.z.mul(19), t.mul(1.7))), w2 = mx_noise_float(vec3(p.x.mul(33).add(5), p.z.mul(33), t.mul(2.6)))
    const caustic = float(1).sub(w1.add(w2.mul(0.6)).abs()).max(0).pow(3.2).mul(1.5)
    net.assign(vec3(caustic.mul(wet)))
    // every drop that lands shows from below as a dark dot with a bright collar
    let pock: any = float(0)
    for (const g of [{ s: 0.05, t: 0.35, k: 51 }, { s: 0.083, t: 0.5, k: 52 }]) {
      const d = drop(p.x.div(g.s).floor(), p.z.div(g.s).floor(), t, g)
      const r1 = vec2(p.x, p.z).sub(d.at).length(), k = d.age.div(0.16)
      pock = pock.add(d.there.select(smoothstep(0.004, 0, r1.sub(k.mul(0.016)).abs()).mul(float(1).sub(k).max(0)).mul(1.1).sub(smoothstep(0.011, 0.004, r1).mul(float(1).sub(k.mul(0.7)).max(0)).mul(0.5)), 0))
    }
    const thin = mix(0.055, 0.105, U.wet)
    const c = stripe(x)
    void v
    return c.mul(c.sqrt().mul(0.6).add(0.55)).mul(lamp.add(sky)).mul(thin).mul(pock.mul(U.wet).add(1).add(net.mul(0.17)).add(wet.mul(0.3)).add(rays.mul(1.5)).max(0.2)).mul(3.1)
  })

  const canvas = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, metalness: 0 })
  canvas.name = 'canvas'
  {
    const x = uv().x, v = uv().y
    const seam = smoothstep(0.012, 0.004, fract(x.sub(P.awnL).div(SCALLOP * 2)).sub(0.025).abs().mul(SCALLOP * 2))
    canvas.colorNode = dye(x, v).mul(mix(1, 0.6, seam)).mul(mix(float(1), float(0.62), U.wet))
    canvas.roughnessNode = mix(float(0.92), float(0.5), U.wet)
    canvas.normalNode = normalMap(texture(weave.normalMap, vec2(x, v.mul(1.9)).mul(3.7)), vec2(0.35))
    canvas.emissiveNode = through(x, v).mul(mix(1, 0.55, seam))
  }
  const top = new THREE.Mesh(cloth, canvas)
  top.castShadow = top.receiveShadow = true
  top.frustumCulled = false
  group.add(top)

  // --- the valance: scallops on a string, each free to swing a little
  const DOWN = 6, ACROSS = SCALLOPS * 12
  const flap = new THREE.PlaneGeometry(1, 1, ACROSS, DOWN)
  const fp = flap.attributes.position as THREE.BufferAttribute, fn = flap.attributes.normal as THREE.BufferAttribute, fu = flap.attributes.uv as THREE.BufferAttribute
  fp.setUsage(THREE.DynamicDrawUsage); fn.setUsage(THREE.DynamicDrawUsage)
  for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= ACROSS; i++) fu.setXY(j * (ACROSS + 1) + i, P.awnL + ((P.awnR - P.awnL) * i) / ACROSS, j / DOWN)
  const swing = new Float32Array(SCALLOPS), swingV = new Float32Array(SCALLOPS)
  const drape = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, metalness: 0 })
  drape.name = 'valance'
  {
    const x = uv().x, v = uv().y
    const p = positionWorld
    const lip = smoothstep(0.86, 0.9, v)
    const c = mix(dye(x, v.mul(0.2).add(0.85)), vec3(0.03, 0.05, 0.04), lip)
    drape.colorNode = c.mul(mix(float(1), float(0.6), U.wet))
    drape.roughnessNode = mix(float(0.9), float(0.34), U.wet)
    drape.normalNode = normalMap(texture(weave.normalMap, vec2(x, v.mul(0.2)).mul(3.7)), vec2(0.4))
    const to = U.lampP.element(0).xyz.sub(p)
    const lamp = U.lampC.element(0).xyz.mul(1.6).div(dot(to, to))
    const run = mx_noise_float(vec2(x.mul(24), v.mul(1.6).sub(st.uTime.mul(2.2)))).mul(0.5).add(0.5)
    const s = stripe(x)
    drape.emissiveNode = s.mul(s.sqrt().mul(0.6).add(0.5)).mul(lamp.add(vec3(U.horizon).mul(0.5))).mul(mix(0.1, 0.17, U.wet)).mul(run.mul(U.wet).mul(0.5).add(0.8)).mul(lip.oneMinus().mul(0.9).add(0.1))
  }
  const skirt = new THREE.Mesh(flap, drape)
  skirt.castShadow = true
  skirt.receiveShadow = true
  skirt.frustumCulled = false
  group.add(skirt)

  // --- the frame it hangs on
  const steel = new THREE.MeshPhysicalNodeMaterial({ metalness: 0.7 })
  steel.name = 'frame'
  {
    const p = positionWorld
    const flake = smoothstep(0.1, 0.35, mx_noise_float(p.mul(31)).mul(0.6).add(mx_noise_float(p.mul(9)).mul(0.6)))
    steel.colorNode = mix(vec3(0.42, 0.43, 0.4), vec3(0.2, 0.085, 0.035), flake)
    steel.roughnessNode = mix(float(0.42), float(0.9), flake)
    steel.metalnessNode = float(0.7).sub(flake.mul(0.6))
  }
  const kit = new Kit()
  kit.add(steel, bar(V(P.awnL - 0.02, BAR_Y - 0.012, BAR_Z + 0.02), V(P.awnR + 0.02, BAR_Y - 0.012, BAR_Z + 0.02), 0.0165, 14))
  kit.add(steel, bar(V(P.awnL - 0.02, TOP_Y - 0.01, TOP_Z - 0.03), V(P.awnR + 0.02, TOP_Y - 0.01, TOP_Z - 0.03), 0.02, 14))
  for (const x of ARMS) {
    // lattice arm: two flat bars folding at an elbow
    const e = V(x, 2.36, 0.42), w = V(x, 2.2, TOP_Z - 0.02), f = V(x, BAR_Y - 0.03, BAR_Z + 0.03)
    kit.add(steel, bar(w, e, 0.012, 10)); kit.add(steel, bar(e, f, 0.0105, 10))
    kit.add(steel, new THREE.CylinderGeometry(0.02, 0.02, 0.05, 14).rotateZ(Math.PI / 2), e.x, e.y, e.z)
    kit.add(steel, new THREE.CylinderGeometry(0.018, 0.018, 0.045, 14).rotateZ(Math.PI / 2), f.x, f.y + 0.005, f.z)
    kit.add(steel, block(0.07, 0.16, 0.02, 0.004), w.x, w.y, w.z + 0.02)
  }
  // the crank hangs where the last person left it
  kit.add(steel, tube([V(P.awnR - 0.24, 2.84, TOP_Z - 0.07), V(P.awnR - 0.25, 2.2, TOP_Z - 0.1), V(P.awnR - 0.25, 1.32, TOP_Z - 0.09), V(P.awnR - 0.25, 1.24, TOP_Z - 0.11), V(P.awnR - 0.25, 1.22, TOP_Z - 0.19), V(P.awnR - 0.25, 1.16, TOP_Z - 0.21), V(P.awnR - 0.25, 1.05, TOP_Z - 0.21)], 0.0075, 8, 40))
  group.add(kit.build())
  st.scene.add(group)

  // --- physics
  const poke = { x: 0, z: 0, lift: 0, on: false }
  /** The bay that is filling too fast, and whether it has given way. */
  const brim = { bay: -1, going: false }
  let gust = 0
  const shape = (b: Belly, x: number, k: number) => {
    const u = clamp((x - b.x0) / (b.x1 - b.x0))
    // deepest a hand's width behind the front bar
    return Math.pow(Math.sin(u * Math.PI), 1.35) * Math.pow(Math.sin(Math.pow(k, 1.7) * Math.PI), 1.1)
  }
  /** Where the cloth would hang here if nobody were pushing it. */
  const rest = (x: number, z: number) => {
    const k = clamp((z - TOP_Z) / (BAR_Z - TOP_Z))
    let v = TOP_Y + (BAR_Y + 0.006 - TOP_Y) * k - Math.sin(k * Math.PI) * 0.03
    for (const b of bellies) if (x > b.x0 && x < b.x1) v -= shape(b, x, k) * b.sag
    return v
  }
  const height = (x: number, z: number) => {
    const fi = clamp((x - P.awnL) / (P.awnR - P.awnL)) * NX, fj = clamp((z - TOP_Z) / (BAR_Z - TOP_Z)) * NZ
    const i = Math.min(NX - 1, fi | 0), j = Math.min(NZ - 1, fj | 0), a = fi - i, b = fj - j
    return (y[j * W + i] * (1 - a) + y[j * W + i + 1] * a) * (1 - b) + (y[(j + 1) * W + i] * (1 - a) + y[(j + 1) * W + i + 1] * a) * b
  }

  const self = {
    group, bellies, poke, height, rest, ARMS,
    /** Litres per second leaving over the front, and where. */
    spill: [] as { x: number; rate: number; wide: number }[],
    /** How hard the canvas snapped back this frame, 0..1. */
    slap: 0,
    /** Fills the bay nearest x until it cannot hold any more. */
    fill(x: number) { let best = 0; bellies.forEach((b, i) => { if (Math.abs((b.x0 + b.x1) / 2 - x) < Math.abs((bellies[best].x0 + bellies[best].x1) / 2 - x)) best = i }); brim.bay = best; brim.going = false },
    swingAt: (x: number) => swing[Math.min(SCALLOPS - 1, Math.max(0, Math.floor((x - P.awnL) / SCALLOP)))],
    brush(x: number, v: number) { const i = Math.floor((x - P.awnL) / SCALLOP); if (i >= 0 && i < SCALLOPS) swingV[i] += v },
    update(dt: number, time: number) {
      const rain = U.rain.value as number
      self.spill.length = 0
      self.slap = 0
      const blow = U.gust.value as number
      gust = wander(time * 0.35, 77) * 0.6 + wander(time * 1.1, 78) * 0.4 + blow * (2.6 + 2.2 * wander(time * 3.1, 79))
      for (let i = 0; i < 3; i++) {
        const b = bellies[i]
        b.water = Math.min(9, b.water + rain * rain * 0.16 * dt)
        const mid = (b.x0 + b.x1) / 2
        const inside = poke.on && poke.x > b.x0 && poke.x < b.x1
        let out = 0
        if (inside && poke.lift > 0.02) out = Math.min(b.water / Math.max(dt, 0.001), 46 * poke.lift * Math.sqrt(b.water) * (0.4 + b.water * 0.2))
        else if (brim.bay === i) {
          // the folds above have found this bay: it fills while you watch, hangs, and goes all at once over the front
          if (!brim.going) { b.water = Math.min(9, b.water + (1.1 + b.water * 0.12) * dt); if (b.water > 8.6) brim.going = true } else out = 7 + b.water * 1.9
          if (brim.going && b.water < 1.1) brim.bay = -1
        } else if (b.water > 6.4) out = (b.water - 6.4) * 0.5
        if (out > 0) {
          b.water -= out * dt
          self.spill.push({ x: inside ? poke.x * 0.6 + mid * 0.4 : mid, rate: out, wide: 0.16 + 0.1 * Math.min(3, b.water) })
        }
        b.want = 0.05 + 0.16 * Math.sqrt(Math.min(b.water, 9) / 9) + (brim.bay === i ? 0.012 * Math.max(0, b.water - 4) : 0)
        const before = b.v
        b.v += ((b.want - b.sag) * 210 - b.v * 7) * dt
        b.sag += b.v * dt
        if (before < -0.35 && b.v > before && Math.abs(b.want - b.sag) < 0.03) self.slap = Math.max(self.slap, Math.min(1, -before))
        pools[i].set(mid, BAR_Z + (TOP_Z - BAR_Z) * 0.33, (b.x1 - b.x0) * (0.2 + 0.03 * b.water), clamp(b.water / 2.5))
      }
      // cloth ripples
      const c2 = 0.2, sub = 2
      for (let s = 0; s < sub; s++) {
        for (let j = 1; j < NZ; j++) for (let i = 1; i < NX; i++) {
          const k = j * W + i
          const lap = h[k - 1] + h[k + 1] + h[k - W] + h[k + W] - 4 * h[k]
          hv[k] += lap * c2 - h[k] * 0.012
          hv[k] *= 0.982
        }
        for (let k = 0; k < h.length; k++) h[k] += hv[k] * 0.5 * tight[k]
      }
      const hitsNow = rain * 60 * dt * 9
      for (let n = 0; n < hitsNow; n++) hv[(1 + Math.floor(Math.random() * (NZ - 1))) * W + 1 + Math.floor(Math.random() * (NX - 1))] -= 0.0007 * Math.random()
      uPoke.value.set(poke.x, poke.z, damp(uPoke.value.z, poke.on ? Math.min(1, poke.lift / 0.12) : 0, 9, dt))
      if (poke.on) for (let j = 1; j < NZ; j++) for (let i = 1; i < NX; i++) {
        const d2 = ((xs[i] - poke.x) ** 2 + (zs[j] - poke.z) ** 2) / 0.032
        if (d2 < 6) { const k = j * W + i, up = poke.lift * Math.exp(-d2); if (h[k] < up) { hv[k] += (up - h[k]) * 0.2; h[k] += (up - h[k]) * 0.6 } }
      }

      for (let j = 0; j < H; j++) {
        const k = j / NZ
        const base = TOP_Y + (BAR_Y + 0.006 - TOP_Y) * k - Math.sin(k * Math.PI) * 0.03
        for (let i = 0; i < W; i++) {
          let v = base
          for (const b of bellies) if (xs[i] > b.x0 && xs[i] < b.x1) v -= shape(b, xs[i], k) * b.sag
          y[j * W + i] = v + h[j * W + i] + wrinkle[j * W + i] * 0.0016 * tight[j * W + i] + gust * 0.006 * Math.sin(k * Math.PI) * tight[j * W + i]
        }
      }
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const k = j * W + i
        pos.setXYZ(k, xs[i], y[k], zs[j])
        const dx = (y[j * W + Math.min(NX, i + 1)] - y[j * W + Math.max(0, i - 1)]) / (((P.awnR - P.awnL) / NX) * (i === 0 || i === NX ? 1 : 2))
        const dz = (y[Math.min(NZ, j + 1) * W + i] - y[Math.max(0, j - 1) * W + i]) / (((BAR_Z - TOP_Z) / NZ) * (j === 0 || j === NZ ? 1 : 2))
        const l = Math.hypot(dx, 1, dz)
        nor.setXYZ(k, -dx / l, 1 / l, -dz / l)
      }
      pos.needsUpdate = true; nor.needsUpdate = true

      // scallops
      for (let i = 0; i < SCALLOPS; i++) {
        const push = (gust - blow * 2.6) * 0.05 + wander(time * 1.7, 100 + i) * 0.035 + rain * 0.02 - blow * (0.36 + 0.42 * wander(time * 4.6 + i * 0.35, 131))
        const nb = (swing[Math.max(0, i - 1)] + swing[Math.min(SCALLOPS - 1, i + 1)]) / 2
        swingV[i] += ((push - swing[i]) * 46 + (nb - swing[i]) * 60 - swingV[i] * 3.4) * dt
        swing[i] = clamp(swing[i] + swingV[i] * dt, -0.85, 1.2)
      }
      for (let i = 0; i <= ACROSS; i++) {
        const x = P.awnL + ((P.awnR - P.awnL) * i) / ACROSS
        const s = (x - P.awnL) / SCALLOP - 0.5, a = Math.floor(s), f = s - a
        const sw = swing[clamp(a, 0, SCALLOPS - 1)] * (1 - f) + swing[clamp(a + 1, 0, SCALLOPS - 1)] * f
        const low = hem(x), drop2 = BAR_Y - low
        const fold = Math.sin(x * 41 + Math.sin(x * 7) * 2) * 0.004
        for (let j = 0; j <= DOWN; j++) {
          const k = j / DOWN, o = j * (ACROSS + 1) + i
          const ang = sw * k
          fp.setXYZ(o, x, BAR_Y - drop2 * k * Math.cos(ang), BAR_Z - 0.012 - Math.sin(ang) * drop2 * k + fold * k)
          fn.setXYZ(o, -Math.cos(x * 41 + Math.sin(x * 7) * 2) * 0.16 * k, 0.06, 1)
        }
      }
      fp.needsUpdate = true; fn.needsUpdate = true
    },
    /** The edge rope that starts at x: how far the hem has swung. */
    hemShift(x: number, out: { dy: number; dz: number }) {
      const s = (x - P.awnL) / SCALLOP - 0.5, a = Math.floor(s), f = s - a
      const sw = swing[clamp(a, 0, SCALLOPS - 1)] * (1 - f) + swing[clamp(a + 1, 0, SCALLOPS - 1)] * f
      const d = BAR_Y - hem(x)
      out.dy = d * (1 - Math.cos(sw)); out.dz = -Math.sin(sw) * d - 0.004
      return out
    },
  }
  for (let i = 0; i < 40; i++) self.update(1 / 60, i / 60)
  return self
}
export type Canopy = Awaited<ReturnType<typeof canopy>>
