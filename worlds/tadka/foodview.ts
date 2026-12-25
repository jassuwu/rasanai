// Six things any Indian cook knows from across the room, drawn from the numbers in food.ts.
import * as THREE from 'three/webgpu'
import {
  abs, attribute, cos, cross, float, Fn, length, max, mix, normalLocal, positionGeometry, positionLocal, sin, step, uv, varying, vec2, vec3,
} from 'three/tsl'
import { byKind, KINDS, SPECS, type Kind } from './food'
import { join, rod, send, sheet } from './geo'
import { dim, hash21, noise2, oilyShadow, smoothstep, bump, perlin } from './optics'

const TAU = Math.PI * 2
const V = THREE.Vector3

/** `few` is for the hundreds that only lie in the dabba. */
export const shapes: Record<Kind, (few?: boolean) => THREE.BufferGeometry> = {
  rai: () => new THREE.IcosahedronGeometry(SPECS.rai.radius, 3),
  jeera: (few) => {
    const body = sheet(few ? 10 : 22, few ? 6 : 16, (a, v, o) => {
      const t = Math.min(1, Math.max(0, v)), x = (t - 0.5) * 0.0056
      const taper = Math.pow(Math.sin(Math.PI * Math.min(0.995, Math.max(0.005, t))), 0.62)
      const r = 0.00086 * taper * (1 + 0.13 * Math.cos(a * TAU * 7))
      o.set(x, Math.cos(a * TAU) * r * 0.86 + 0.0004 * Math.sin(t * Math.PI), Math.sin(a * TAU) * r)
    })
    const tail = sheet(few ? 3 : 6, few ? 2 : 5, (a, v, o) => o.set(0.0026 + v * 0.0011, 0.00006 * Math.cos(a * TAU) * (1 - v * 0.7), 0.00006 * Math.sin(a * TAU) * (1 - v * 0.7)))
    return join(body, tail)
  },
  urad: (few) => {
    const dome = sheet(few ? 12 : 26, few ? 3 : 9, (a, v, o) => { const t = v * Math.PI * 0.5, r = Math.sin(t); o.set(Math.cos(a * TAU) * r * 0.00235, Math.cos(t) * 0.00125 - 0.0004, Math.sin(a * TAU) * r * 0.0017) })
    const flat = sheet(few ? 12 : 26, few ? 1 : 4, (a, v, o) => { const r = 1 - v; o.set(Math.cos(a * TAU) * r * 0.00235, -0.0004 - 0.00018 * Math.sin(v * Math.PI * 0.5) + 0.0003 * v * v, Math.sin(a * TAU) * r * 0.0017) })
    return join(dome, flat)
  },
  patta: () => {
    const leaf = sheet(18, 10, (a, v, o) => {
      const t = Math.min(1, Math.max(0, a)), s = v * 2 - 1
      const w = 0.0092 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.82)), 0.72) * (1 - 0.18 * t)
      const x = (t - 0.5) * 0.037
      o.set(x, 0.0024 * Math.abs(s) ** 1.6 * (w / 0.009) - 0.0016 * Math.sin(t * Math.PI) + 0.0004 * Math.sin(t * 19 + s * 3) * Math.abs(s), s * w)
    })
    const stalk = rod([new V(-0.0215, 0.0004, 0), new V(-0.0195, 0, 0.0002), new V(-0.0165, -0.0005, 0)], 0.00034, 6, 6)
    stalk.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(stalk.attributes.position.count * 2).fill(0.5), 2))
    return join(leaf, stalk)
  },
  mirch: () => {
    const bend = (t: number, o: THREE.Vector3) => o.set(-0.026 + t * 0.055, 0.0012 * Math.sin(t * 5), 0.0016 - 0.0045 * Math.sin(t * Math.PI) + 0.0042 * t * t)
    const body = sheet(28, 44, (a, v, o) => {
      const t = Math.min(1, Math.max(0, v))
      bend(t, o)
      const r = 0.0052 * Math.pow(Math.max(0, 1 - t), 0.55) * Math.min(1, Math.pow(t / 0.07, 0.5) + 0.12) * (1 + 0.07 * Math.sin(t * 23) * Math.sin(a * TAU * 2 + t * 9))
      const w = a * TAU
      const k = 1 + 0.11 * Math.sin(w * 3 + t * 4) + 0.05 * Math.sin(w * 7 - t * 15)
      o.y += Math.cos(w) * r * k * 0.82; o.z += Math.sin(w) * r * k
    })
    const cap = sheet(16, 5, (a, v, o) => { const r = 0.0009 + v * 0.0037 * (1 + 0.16 * Math.cos(a * TAU * 5)); o.set(-0.0277 + v * v * 0.0032, Math.cos(a * TAU) * r * 0.86, 0.0016 + Math.sin(a * TAU) * r) })
    const stem = rod([new V(-0.041, 0.003, 0.0052), new V(-0.036, 0.0016, 0.003), new V(-0.0305, 0.0002, 0.0018), new V(-0.027, 0, 0.0016)], 0.00085, 14, 8)
    for (const g of [cap, stem]) { const c = g.attributes.uv; for (let i = 0; i < c.count; i++) c.setXY(i, c.getX(i), -1) }
    return join(body, cap, stem)
  },
  lasun: () => sheet(24, 18, (a, v, o) => {
    const t = v * Math.PI, w = a * TAU
    const x = -Math.cos(t), r = Math.sin(t) * (1 - 0.32 * x)
    o.set(x * 0.0062, Math.cos(w) * r * 0.0021 * (Math.cos(w) < 0 ? 0.35 : 1), Math.sin(w) * r * 0.0039 - 0.0008 * (1 - x * x))
  }),
}

/** Raw, just right, dark, burnt. */
const ramp = (b: any, a: any, c: any, d: any, e: any) => mix(mix(a, c, smoothstep(0.04, 0.5, b)), mix(d, e, smoothstep(0.95, 1.5, b)), smoothstep(0.5, 0.95, b))

/** three places the instance before it asks for positionNode, so a change of shape has to be turned the way the seed is turned. */
const bent = (offset: any): any => {
  const q: any = attribute('turn', 'vec4')
  const v = offset.mul(attribute('more', 'vec4').w)
  return positionLocal.add(v).add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2))
}

/** `state` = brown, oiliness, popped, seed. `more` = puff, water, heat, size. */
export function skin(kind: Kind, live = true): THREE.MeshPhysicalNodeMaterial {
  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, roughness: 0.55 })
  const state: any = live ? varying(attribute('state', 'vec4')) : null
  const more: any = live ? varying(attribute('more', 'vec4')) : null
  const seed = live ? state.w : varying(attribute('seed', 'float'))
  const b = live ? state.x : float(0), oiled = live ? state.y : float(0), popped = live ? state.z : float(0), wet = live ? more.y : float(1)
  const puff = live ? attribute('more', 'vec4').x : float(0)
  const p = positionGeometry
  const tone = seed.sub(0.5)
  if (kind === 'rai') {
    const q = p.mul(1 / SPECS.rai.radius)
    const raw = mix(vec3(0.03, 0.0165, 0.012), vec3(0.105, 0.045, 0.024), smoothstep(0.45, 1, seed))
    const net = abs(perlin(q.mul(6.5).add(seed.mul(40)))).mul(0.6)
    const split = smoothstep(0.1, 0.0, abs(q.y.add(perlin(q.mul(2.2).add(seed.mul(9))).mul(0.5)))).mul(popped)
    const husk = mix(raw, vec3(0.3, 0.235, 0.17).add(tone.mul(0.09)), popped.mul(0.9))
    const inside = vec3(0.62, 0.44, 0.13)
    m.colorNode = mix(mix(husk, inside, split), vec3(0.012, 0.008, 0.006), smoothstep(0.9, 1.5, b)).mul(float(0.8).add(net))
    m.roughnessNode = mix(float(0.5), float(0.2), oiled).add(popped.mul(0.12))
    if (live) m.positionNode = bent(p.mul(attribute('state', 'vec4').z.mul(perlin(q.mul(1.6).add(attribute('state', 'vec4').w.mul(31))).mul(0.42))))
  } else if (kind === 'jeera') {
    const rib = cos(uv().x.mul(TAU * 7)).mul(0.5).add(0.5)
    const raw = mix(vec3(0.155, 0.098, 0.04), vec3(0.4, 0.29, 0.13), rib).mul(float(1).add(tone.mul(0.5)))
    m.colorNode = ramp(b, raw, raw.mul(vec3(0.72, 0.5, 0.32)), vec3(0.075, 0.03, 0.012), vec3(0.011, 0.007, 0.006))
    m.roughnessNode = mix(float(0.72), float(0.27), oiled)
  } else if (kind === 'urad') {
    const mark = noise2(p.xz.mul(1900).add(seed.mul(77)))
    const raw = vec3(0.79, 0.69, 0.47).mul(float(0.86).add(mark.mul(0.2))).mul(float(1).add(tone.mul(0.12)))
    const edge = smoothstep(0.6, 1, length(p.xz.div(vec2(0.00235, 0.0017))))
    const bb = b.mul(float(0.8).add(edge.mul(0.45)).add(tone.mul(0.3)))
    m.colorNode = ramp(bb, raw, vec3(0.66, 0.31, 0.062), vec3(0.19, 0.055, 0.014), vec3(0.014, 0.008, 0.006))
    m.roughnessNode = mix(float(0.6), float(0.24), oiled)
  } else if (kind === 'patta') {
    const s = uv().y.sub(0.5).mul(2), t = uv().x
    const vein = smoothstep(0.075, 0.0, abs(sin(t.sub(abs(s).mul(0.26)).mul(38)))).mul(smoothstep(0.02, 0.2, abs(s))).mul(0.5)
    const mid = smoothstep(0.075, 0.015, abs(s))
    const top = mix(vec3(0.02, 0.073, 0.012), vec3(0.046, 0.128, 0.02), noise2(vec2(t.mul(14), s.mul(6)).add(seed.mul(50)))).mul(float(1).add(tone.mul(0.6)))
    const green = mix(top, vec3(0.15, 0.235, 0.06), max(mid, vein.mul(0.6)))
    // Fried, the leaf goes from cloth to glass: darker, thinner, brighter where light comes through.
    m.colorNode = ramp(b.mul(0.85), mix(vec3(0.034, 0.115, 0.012), green, wet.mul(0.75).add(0.25)), vec3(0.052, 0.12, 0.012), vec3(0.075, 0.06, 0.01), vec3(0.011, 0.008, 0.005))
    const drops = live ? smoothstep(0.72, 0.8, noise2(vec2(t.mul(34), s.mul(13)).add(seed.mul(90)))).mul(smoothstep(0.75, 1, wet)) : smoothstep(0.7, 0.8, noise2(vec2(t.mul(34), s.mul(13)).add(seed.mul(90))))
    m.roughnessNode = mix(mix(float(0.5), float(0.3), oiled), float(0.12), drops)
    m.specularIntensity = 0.55
    m.normalNode = bump(vein.mul(-0.00012).sub(mid.mul(0.0002)).add(drops.mul(0.0004)))
    m.side = THREE.DoubleSide
    // Curls along the midrib and shrinks as the water goes.
    if (live) {
      const k = attribute('more', 'vec4').y.oneMinus()
      const c = k.mul(k)
      const crinkle = perlin(vec3(p.x.mul(120), p.z.mul(120), attribute('state', 'vec4').w.mul(40)))
      m.positionNode = bent(vec3(p.x.mul(c).mul(-0.12), p.z.mul(p.z).mul(c.mul(46)).add(p.x.mul(p.x).mul(c).mul(attribute('state', 'vec4').w.sub(0.35).mul(16))).add(crinkle.mul(c).mul(0.0014)), p.z.mul(c).mul(-0.24)))
    }
  } else if (kind === 'mirch') {
    const stem = step(uv().y, -0.5)
    const fold = perlin(vec3(uv().x.mul(9), uv().y.mul(26), seed.mul(20))).add(perlin(vec3(uv().x.mul(26), uv().y.mul(60), seed.mul(9))).mul(0.4))
    const raw = mix(vec3(0.17, 0.008, 0.006), vec3(0.36, 0.022, 0.009), smoothstep(-0.4, 0.5, fold)).mul(float(1).add(tone.mul(0.4)))
    const swollen = vec3(0.27, 0.011, 0.005)
    const flesh = ramp(b, mix(raw, swollen, more ? more.x : 0), vec3(0.21, 0.011, 0.006), vec3(0.075, 0.01, 0.005), vec3(0.012, 0.007, 0.005))
    m.colorNode = mix(flesh, ramp(b, vec3(0.36, 0.25, 0.1), vec3(0.2, 0.11, 0.035), vec3(0.06, 0.03, 0.012), vec3(0.01, 0.008, 0.006)), stem)
    m.roughnessNode = mix(mix(float(0.33), float(0.16), oiled), float(0.75), stem)
    m.normalNode = bump(fold.mul(more ? more.x.mul(-0.7).add(1) : 1).mul(0.00042).mul(float(1).sub(stem)))
    // Too much sky on dark red is purple, and too much shine is plastic.
    m.clearcoat = 0.15
    m.clearcoatRoughness = 0.24
    dim(m, 0.16)
    if (live) m.positionNode = positionLocal.add(normalLocal.mul(puff.mul(0.0019)).mul(smoothstep(0.02, 0.2, uv().y)).mul(smoothstep(1, 0.6, uv().y)))
  } else {
    const face = smoothstep(-0.0004, 0.0006, p.y)
    const streak = noise2(vec2(p.x.mul(700), p.z.mul(2400)).add(seed.mul(30)))
    const raw = mix(vec3(0.8, 0.7, 0.45), vec3(0.88, 0.8, 0.58), streak).mul(float(0.95).add(tone.mul(0.1)))
    const edge = smoothstep(0.55, 1, length(p.xz.div(vec2(0.0062, 0.0042))))
    const bb = b.mul(float(0.62).add(edge.mul(0.75)).add(streak.mul(0.2)))
    m.colorNode = ramp(bb, raw, vec3(0.68, 0.34, 0.075), vec3(0.2, 0.06, 0.014), vec3(0.016, 0.009, 0.006))
    m.roughnessNode = mix(float(0.36), float(0.2), oiled).add(face.mul(0.05))
    m.normalNode = bump(streak.mul(0.00016))
  }
  m.receivedShadowNode = oilyShadow
  return m
}
void [Fn, hash21]

export interface FoodView { group: THREE.Group; sync(): void }

export function foodView(): FoodView {
  const group = new THREE.Group()
  const sets = KINDS.map((kind) => {
    const g = shapes[kind]()
    const n = SPECS[kind].cap
    const state = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), more = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)
    const turn = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)
    for (const x of [state, more, turn]) x.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('turn', turn)
    g.setAttribute('state', state); g.setAttribute('more', more)
    const mesh = new THREE.InstancedMesh(g, skin(kind), n)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
    return { kind, mesh, state, more, turn, empty: false }
  })
  const mat = new THREE.Matrix4(), one = new THREE.Vector3()
  return {
    group,
    sync() {
      for (const s of sets) {
        const list = byKind[s.kind]
        // Spares are not drawn at all. One always is, so that the first pinch finds everything ready.
        let last = -1
        for (let i = 0; i < list.length; i++) if (list[i].alive) last = i
        if (last < 0) { if (s.empty) continue; s.empty = true; last = 0 } else s.empty = false
        s.mesh.count = last + 1
        for (let i = 0; i <= last; i++) {
          const b = list[i]
          one.setScalar(b.alive ? b.size : 0)
          s.mesh.setMatrixAt(i, mat.compose(b.c, b.q, one))
          const a = s.state.array as Float32Array, c = s.more.array as Float32Array, o = i * 4
          // Oil stays on whatever has been in it.
          a[o] = b.brown; a[o + 1] = b.inOil > 0.02 ? 1 : b.brown > 0.001 || b.popped ? Math.max(0.7, a[o + 1]) : b.alive ? 0 : 0; a[o + 2] = b.popped ? 1 : 0; a[o + 3] = b.seed
          c[o] = b.puff; c[o + 1] = b.water; c[o + 2] = b.t; c[o + 3] = b.size
          b.q.toArray(s.turn.array, o)
        }
        send(s.mesh.instanceMatrix, (last + 1) * 16); send(s.state, (last + 1) * 4); send(s.more, (last + 1) * 4); send(s.turn, (last + 1) * 4)
      }
    },
  }
}
