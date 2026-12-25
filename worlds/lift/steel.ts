import * as THREE from 'three/webgpu'
import {
  cameraPosition, cubeTexture, dot, exp, float, Fn, fract, frameId, max, min, mix, mx_noise_float, normalWorldGeometry, positionWorld, reflect, screenCoordinate, smoothstep,
  texture, uniform, uniformArray, uv, vec2, vec3, vec4,
} from 'three/tsl'
import { random } from '@core/feel'
import { CAR } from './car.ts'
import type { Mirror } from './mirror.ts'

type N = any
const sat = (x: N): N => x.clamp(0, 1)

/** Things about the steel that change while you look at it. */
export const steel = {
  /** Where attention rests on the door plane (x, y) and how much: what you really look at comes a little clearer. */
  attention: uniform(new THREE.Vector3(0, 1.6, 0)),
  /** While two people look at each other, everything that is not them goes soft and a little dark. */
  hush: uniform(0),
  /** How much of a met face is read a second time, close together. */
  clear: uniform(0.9),
  /** The most light that is left in the eyes of somebody you have met. */
  dark: uniform(0.03),
  /** Everything baked into the side walls follows the lamps through this. */
  lamps: uniform(1),
  /** What comes in through the open doors, for walls that only know the car with its doors shut. */
  outside: uniform(new THREE.Color(0)),
  open: uniform(0),
  /** Standing people for the side walls: x, z, height, how much of them is there. */
  who: uniformArray(Array.from({ length: 9 }, () => new THREE.Vector4(0, -9, 1.7, 0))),
  coat: uniformArray(Array.from({ length: 9 }, () => new THREE.Vector4(0.1, 0.1, 0.1, 1))),
  legs: uniformArray(Array.from({ length: 9 }, () => new THREE.Vector4(0.1, 0.1, 0.1, 1))),
}

const TINT = vec3(0.7, 0.685, 0.655)
const TAPS = 12

/** Slow waves for every sheet, baked: red and green bend it sideways, blue bends it up and down. Repeats every WAVE metres. */
const WAVE = 4
let waves: THREE.DataTexture | null = null
function dents() {
  if (waves) return waves
  const n = 128, data = new Float32Array(n * n * 4)
  const bump = (seed: number, cells: number) => {
    const rnd = random(seed), g = Float32Array.from({ length: cells * cells }, () => rnd() * 2 - 1)
    const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
    return (x: number, y: number) => {
      const u = x * cells, v = y * cells, i = Math.floor(u), k = Math.floor(v), a = ease(u - i), b = ease(v - k)
      const q = (p: number, r: number) => g[(r % cells) * cells + (p % cells)]
      return (q(i, k) * (1 - a) + q(i + 1, k) * a) * (1 - b) + (q(i, k + 1) * (1 - a) + q(i + 1, k + 1) * a) * b
    }
  }
  const slow = bump(5, 8), quick = bump(9, 20), tall = bump(3, 7)
  for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) { data[o] = slow(x / n, y / n) * 0.62 + quick(x / n, y / n) * 0.2; data[o + 2] = tall(x / n, y / n) * 0.7; data[o + 3] = 1 }
  waves = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.FloatType)
  // half floats can be filtered everywhere, whole ones cannot
  waves.image.data = Uint16Array.from(data, THREE.DataUtils.toHalfFloat) as any
  waves.type = THREE.HalfFloatType
  waves.wrapS = waves.wrapT = THREE.RepeatWrapping
  waves.minFilter = waves.magFilter = THREE.LinearFilter
  waves.needsUpdate = true
  return waves
}

/** Three lobes of the same grain: a core you can recognise a face in, a drag, and a long smear. Radians. */
const LOBES = [[0.0042, 0.56], [0.021, 0.27], [0.095, 0.17]] as const
/** Where the taps go: close together in the middle, where the core is, and out to the end of the smear. */
const EDGE = Array.from({ length: TAPS + 1 }, (_, i) => { const u = (i / TAPS) * 2 - 1; return Math.sign(u) * Math.abs(u) ** 2.5 * LOBES[2][0] * 2.1 })

/**
 * Door steel: everything it shows comes from the planar mirror. Blur is an angle, so it grows with the distance of the
 * thing behind the plane, tap by tap: what touches the door is sharp in front of a smeared back wall.
 */
export function mirrorSteel(m: Mirror, o: { grain: THREE.Texture; wear: THREE.Texture; size: [number, number]; seed: number; tilt?: N; polish?: number; dirt?: number }) {
  const mat = Object.assign(new THREE.MeshBasicNodeMaterial(), { steel: true })
  // what tells one sheet from another goes in as numbers, so that all of them are one shader
  const size: N = uniform(new THREE.Vector2(...o.size)), shift: N = uniform(new THREE.Vector2(o.seed * 0.137, o.seed * 0.291))
  const tilt: N = o.tilt ?? uniform(new THREE.Vector2()), smears: N = uniform(o.dirt ?? 1), dull: N = uniform(1 / (o.polish ?? 1))
  mat.colorNode = Fn(() => {
    const P: N = positionWorld
    const at: N = uv()
    const metres: N = at.mul(size)
    const ray: N = P.sub(m.eye)
    const Q: N = m.eye.add(ray.mul(m.plane.sub(m.eye.z).div(ray.z)))
    const clip: N = m.vp.mul(vec4(Q, 1))
    const straight: N = vec2(clip.x.div(clip.w).mul(0.5).add(0.5), clip.y.div(clip.w).mul(-0.5).add(0.5)).toVar()
    const e: N = clip.w
    const aspect = m.aspect
    const texel: N = vec2(m.columns, m.rows).reciprocal()

    const look: N = steel.attention
    const near: N = exp(Q.xy.sub(look.xy).mul(vec2(1, 0.86)).length().div(float(0.17).add(steel.hush.mul(0.05))).pow(2).negate()).mul(look.z)
    // two people looking at each other do not see the fingerprints between them
    const met: N = sat(near.sub(1).mul(1.6))
    const eyes: N = met.mul(exp(Q.xy.sub(look.xy).length().div(0.04).pow(2).negate()))

    // sheet metal is never flat: it breathes over its stiffeners
    const gap = (x: number, y: number): N => sat(float(1).sub(e.div(m.dist(straight.add(texel.mul(vec2(x, y))).clamp(0.002, 0.998)).max(0.05))))
    const far0: N = gap(-13, 5).add(gap(11, -9)).add(gap(4, 15)).add(gap(-5, -14)).mul(0.25)
    const sway: N = texture(dents(), metres.div(WAVE).add(shift)).level(float(0))
    const w1: N = sway.r, w2: N = sway.b
    const g: N = texture(o.grain, metres.mul(vec2(1.35, 3.4)))
    const fine: N = texture(o.grain, metres.mul(vec2(3.1, 9.2)).add(0.37))
    const worn: N = texture(o.wear, at)
    const scratch: N = worn.r, grease: N = worn.g, grime: N = worn.b
    const slope: N = g.g.sub(0.5).mul(0.011).add(fine.g.sub(0.5).mul(0.007)).mul(met.mul(-0.7).add(1))
    const bend: N = vec2(w1.mul(0.0075).add(tilt.x), w2.mul(0.006).add(tilt.y).add(slope)).mul(2).mul(far0)
    const uv0: N = straight.add(vec2(bend.x.mul(m.focal).div(aspect), bend.y.mul(m.focal))).toVar()

    const dirt: N = smears.mul(met.mul(-0.85).add(1))
    const away: N = steel.hush.mul(float(1).sub(near.min(1)))
    const soft: N = float(1).add(grease.mul(dirt).mul(2.6)).add(grime.mul(dirt).mul(1.5)).mul(mix(float(1), float(0.42), near.min(1)).mul(mix(float(1), float(0.5), near.sub(1).max(0).mul(1.4)))).mul(dull).mul(away.mul(2.4).add(1))

    // the frame count turns the steps between taps into something the eye averages
    const j: N = fract(fract(dot(screenCoordinate.xy.add(float((frameId as any).mod(8)).mul(5.588238)), vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5)
    const sums = LOBES.map(() => vec4(0).toVar())
    const fineness: N = m.focal.mul(m.rows).log2().toVar()
    for (let i = 0; i < TAPS; i++) {
      const step = EDGE[i + 1] - EDGE[i]
      const off: N = j.add(0.5).mul(step).add(EDGE[i])
      const lod: N = fineness.add(Math.log2(step)).max(0).mul(0.8)
      const tap: N = vec2(uv0.x, uv0.y.add(off.mul(m.focal))).clamp(0.002, 0.998)
      const c: N = m.color(tap).level(lod).rgb.min(vec3(24))
      const s: N = sat(float(1).sub(e.div(m.dist(tap).max(0.05)))).max(0.03)
      LOBES.forEach(([sigma], l) => {
        const r: N = soft.mul(sigma).mul(s).max(0.0007)
        const x: N = off.div(r)
        const w: N = exp(x.mul(x).mul(-0.5)).div(r).mul(step)
        sums[l].addAssign(vec4(c.mul(w), w))
      })
    }
    const haze: N = m.color(uv0.clamp(0.02, 0.98)).level(5.5).rgb.min(vec3(6))
    const core: N = mix(float(LOBES[0][1]), float(0.76), near.min(1)).add(near.sub(1).max(0).mul(0.24)).mul(sat(float(1).sub(grease.mul(dirt).mul(1.1)).sub(grime.mul(dirt).mul(0.5)))).mul(away.mul(-0.6).add(1))
    const rest: N = float(1).sub(core)
    const share = LOBES[1][1] + LOBES[2][1]
    const lobe = (l: number): N => sums[l].rgb.div(sums[l].a.max(1e-5))
    // The taps are too far apart for the finest grain, and what goes first is what lies across it: eyes and a mouth. On a face you
    // have found, the core is asked for again, close to.
    const close = (o: number): N => m.color(uv0.add(vec2(0, float(o).mul(m.focal))).clamp(0.002, 0.998)).level(float(0)).rgb.min(vec3(24))
    const clear: N = close(0).mul(0.4).add(close(0.0011).add(close(-0.0011)).mul(0.3))
    // Each lamp leaves its point in an eye, and at this size they melt into a pale iris that nobody has. In a warm face only eyes are
    // without colour, so that is where the light is held down.
    const pale: N = smoothstep(0.27, 0.42, clear.b.div(clear.r.max(1e-3))).mul(sat(eyes.mul(1.6)))
    const held: N = clear.div(dot(clear, vec3(0.3, 0.59, 0.11)).div(steel.dark).max(1)).mul(vec3(1.14, 0.97, 0.72))
    const first: N = mix(lobe(0), mix(clear, held, pale), sat(near.min(1).mul(0.35).add(met)).mul(steel.clear))
    let c: N = first.mul(core).add(lobe(1).mul(rest).mul(LOBES[1][1] / share)).add(lobe(2).mul(rest).mul(LOBES[2][1] / share))
    c = mix(c, haze, sat(grease.mul(0.32).add(0.06)))
    // grain catches the light one hair at a time
    c = c.mul(g.r.sub(0.5).mul(0.34).add(fine.r.sub(0.5).mul(0.26)).add(1).add(g.b.sub(0.5).mul(0.12)))
    c = mix(c, haze.mul(1.5).add(lobe(2).mul(0.35)), sat(scratch.mul(0.62).mul(met.mul(-0.7).add(1))))
    // nor the lamp on a forehead; at other times a brow gives way a little and the lamps themselves stay as bright as they are
    const lum: N = dot(c, vec3(0.3, 0.59, 0.11)).toVar()
    c = c.div(lum.sub(0.3).max(0).mul(mix(exp(lum.mul(-0.4)).mul(0.6), float(0.9), met)).add(1))
    return c.mul(TINT).mul(mix(vec3(1), vec3(0.5, 0.44, 0.36), sat(grime.mul(dirt).mul(0.9)))).mul(away.mul(-0.38).add(1))
  })()
  return mat
}

/** The car as the side walls see it: captured once with nobody in it, then sampled as a box, with people added back. */
export function boxSteel(room: THREE.CubeTexture, o: { grain: THREE.Texture; wear: THREE.Texture; size: [number, number] }) {
  const mat = Object.assign(new THREE.MeshBasicNodeMaterial(), { steel: true, box: true })
  const lo = vec3(-CAR.w / 2, 0, 0), hi = vec3(CAR.w / 2, CAR.h, CAR.d), mid = vec3(0, 1.35, CAR.d / 2)
  mat.colorNode = Fn(() => {
    const P: N = positionWorld
    const n: N = normalWorldGeometry
    const at: N = uv()
    const metres: N = at.mul(vec2(o.size[0], o.size[1]))
    const g: N = texture(o.grain, metres.mul(vec2(1.35, 3.4)).add(0.21))
    const worn: N = texture(o.wear, at)
    const bulge: N = mx_noise_float(vec3(P.y.mul(1.4), P.z.mul(2.3), P.x))
    const V: N = P.sub(cameraPosition).normalize()
    const R0: N = reflect(V, n).normalize()
    let sum: N = vec3(0)
    let total = 0
    const j: N = fract(fract(dot(screenCoordinate.xy.add(float((frameId as any).mod(8)).mul(5.588238)), vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5)
    for (let i = -4; i <= 4; i++) {
      const w = Math.exp(-i * i * 0.14)
      const R: N = vec3(R0.x, R0.y.add(j.add(i).mul(0.1)).add(bulge.mul(0.03)).add(g.g.sub(0.5).mul(0.07)), R0.z.add(bulge.mul(0.035))).normalize()
      const inv: N = vec3(1).div(R)
      const far: N = max(hi.sub(P).mul(inv), lo.sub(P).mul(inv))
      const t: N = min(min(far.x, far.y), far.z).max(0)
      const H: N = P.add(R.mul(t))
      let c: N = (cubeTexture(room, H.sub(mid)) as any).level(2).rgb.min(vec3(5))
      // an open doorway is not in the capture
      const door: N = smoothstep(0.12, -0.05, H.x.abs().sub(steel.open.mul(CAR.gap))).mul(smoothstep(CAR.door + 0.05, CAR.door - 0.1, H.y)).mul(smoothstep(0.03, 0, H.z)).mul(steel.open)
      c = mix(c.mul(steel.lamps), steel.outside, door)
      sum = sum.add(c.mul(w))
      total += w
    }
    let c: N = sum.div(total).toVar()
    // people, as the soft columns that rough steel makes of them
    const flat: N = vec2(R0.x, R0.z).normalize()
    const rise: N = R0.y.div(vec2(R0.x, R0.z).length().max(0.05))
    for (let i = 0; i < 9; i++) {
      const w: N = steel.who.element(i)
      const to: N = w.xy.sub(P.xz)
      const t: N = dot(to, flat)
      const aside: N = to.x.mul(flat.y).sub(to.y.mul(flat.x)).add(bulge.mul(0.05).mul(t)).abs()
      const blur: N = t.mul(0.1).add(0.025)
      const y: N = P.y.add(rise.mul(t)).add(g.g.sub(0.5).mul(0.12).mul(t))
      const vb: N = t.mul(0.22).add(0.05)
      const neck: N = w.z.mul(0.84)
      const head: N = smoothstep(neck.sub(vb), neck.add(vb), y)
      const wide: N = mix(float(0.215), float(0.085), head)
      const cover: N = smoothstep(wide.add(blur), wide.sub(blur), aside).mul(smoothstep(0, 0.12, t)).mul(smoothstep(w.z.add(vb), w.z.sub(vb), y)).mul(w.w)
      const cloth: N = mix((steel.legs.element(i) as N).rgb, (steel.coat.element(i) as N).rgb, smoothstep(w.z.mul(0.52).sub(vb), w.z.mul(0.52).add(vb), y))
      const skin: N = vec3(0.17, 0.095, 0.06)
      const shade: N = mix(cloth, skin, head).mul(mix(float(0.35), float(1.1), sat(y.div(1.7)))).mul(steel.lamps)
      c.assign(mix(c, shade, cover.mul(0.86)))
    }
    c = mix(c, vec3(dot(c, vec3(0.33))).mul(1.2), sat(worn.g.mul(0.35)))
    const corner: N = smoothstep(0, 0.16, P.z).mul(smoothstep(0, 0.16, float(CAR.d).sub(P.z))).mul(0.45).add(0.55)
    const lit: N = c.mul(TINT).mul(g.r.sub(0.5).mul(0.5).add(1)).mul(corner)
    return lit.add(c.mul(worn.r).mul(0.45)).mul(mix(vec3(1), vec3(0.5, 0.44, 0.36), sat(worn.b.mul(0.8))))
  })()
  return mat
}
