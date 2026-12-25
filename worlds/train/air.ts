import * as THREE from 'three/webgpu'
import {
  cameraPosition, clamp, dot, exp, float, floor, Fn, fog, fract, max, mix, mx_noise_float, positionWorld, pow, smoothstep, uniform, vec2, vec3,
} from './tsl.ts'
import type { Stage } from '@core/stage'
import { COACH, LENGTH, LOCO, RAIL_Y, TRACK_Z } from './plan.ts'

type N = any

/** The light at one moment of the evening. Colours are linear and carry their own strength. */
interface Mood {
  height: number
  sun: [number, number, number]
  zenith: [number, number, number]
  horizon: [number, number, number]
  glow: [number, number, number]
  earth: [number, number, number]
  cloud: [number, number, number]
  haze: number
  stars: number
  exposure: number
}
const deg = Math.PI / 180
const MOODS: Mood[] = [
  { height: 8.2, sun: [9.6, 5.6, 2.5], zenith: [0.1, 0.21, 0.42], horizon: [0.72, 0.5, 0.29], glow: [2.7, 1.12, 0.24], earth: [0.17, 0.115, 0.05], cloud: [1.35, 0.8, 0.42], haze: 0.00078, stars: 0, exposure: 0.84 },
  { height: 3.6, sun: [6.4, 2.75, 0.95], zenith: [0.09, 0.15, 0.32], horizon: [0.56, 0.36, 0.28], glow: [2.5, 0.85, 0.2], earth: [0.12, 0.07, 0.035], cloud: [1.5, 0.62, 0.32], haze: 0.001, stars: 0, exposure: 1.1 },
  { height: -3.5, sun: [0, 0, 0], zenith: [0.022, 0.042, 0.115], horizon: [0.14, 0.105, 0.15], glow: [0.72, 0.21, 0.06], earth: [0.018, 0.016, 0.02], cloud: [0.24, 0.085, 0.085], haze: 0.0011, stars: 0.35, exposure: 2.35 },
  { height: -8, sun: [0, 0, 0], zenith: [0.0065, 0.012, 0.037], horizon: [0.032, 0.036, 0.066], glow: [0.105, 0.042, 0.03], earth: [0.005, 0.0055, 0.009], cloud: [0.018, 0.013, 0.022], haze: 0.0012, stars: 1, exposure: 3.4 },
]
/** The layer of the visitor's own hand. */
export const OWN = 5
export const SUN_SIDE = -9 * deg
/** World size of one drawn pixel at one metre. Everything thin is kept just wider than this. */
export const pixel = uniform(0.001)

const v3 = () => uniform(new THREE.Vector3())

export interface Air {
  /** 0 gold, 1 red and low, 2 dusk, 3 first dark. */
  evening: number
  sunDir: N
  sunColor: N
  zenith: N
  horizon: N
  glow: N
  earth: N
  /** Nose of the train in world x. Drives its shadow everywhere. */
  nose: N
  /** How strongly the carriages' own lamps are on. */
  lamp: N
  /** How much of the sun reaches the visitor's own eye, slowly. */
  disc: N
  light: THREE.DirectionalLight
  fill: THREE.HemisphereLight
  /** What the bright field behind the visitor gives back to whoever looks out at it. Not in the scene: only faces need it. */
  front: THREE.DirectionalLight
  /** How much more of it reaches a face that is being looked at. */
  face: number
  exposure: number
  /** What the sky looks like in a direction, without clouds. Fog, paint and glass use the same one. */
  sky(dir: N): N
  /** 0..1 of the sun getting past the train to a point in the world. */
  past(p: N): N
  /** The same for the visitor, on the CPU, for sound and glare. */
  pastEye(nose: number): number
  step(evening: number): void
}

export function air(st: Stage): Air {
  const { scene, uTime } = st
  const u = {
    dir: v3(), sun: v3(), zenith: v3(), horizon: v3(), glow: v3(), earth: v3(), cloud: v3(),
    haze: uniform(0), stars: uniform(0), nose: uniform(-1e4), disc: uniform(1), lamp: uniform(0),
  }

  const sky = (dir: N): N => {
    const h = dir.y.max(0)
    const mu = dot(dir, u.dir).max(0)
    const low = exp(h.mul(-5.5))
    const base = mix(u.zenith, u.horizon, low.mul(0.72).add(exp(h.mul(-1.6)).mul(0.28)))
    // The band opposite the sun, where the earth's own shadow stands in the air.
    const away = dot(dir, u.dir).negate().max(0).mul(exp(h.sub(0.16).pow(2).mul(-60)))
    const ring = pow(mu, 5).mul(0.2).mul(exp(h.mul(-3.2))).add(pow(mu, 34).mul(0.4)).add(pow(mu, 420).mul(1.1))
    return base.add((u.glow as N).mul(ring)).add(vec3(0.1, 0.03, 0.045).mul(u.horizon).mul(away))
  }

  // --- the sun's way past the train
  const pulse = (x: N, a: N | number, b: N | number, w: N) => clamp(x.sub(a).div(w).add(0.5), 0, 1).sub(clamp(x.sub(b).div(w).add(0.5), 0, 1))
  const comb = (x: N, period: number, wide: N | number, w: N) => {
    const F = (v: N) => floor(v.div(period)).mul(wide).add(fract(v.div(period)).mul(period).min(wide))
    return F(x.add(w.mul(0.5))).sub(F(x.sub(w.mul(0.5)))).div(w)
  }
  /** One side wall. `c` is along the coach from its middle, `y` above the rail, `slim` narrows every opening. */
  const wall = (c: N, y: N, w: N, slim: number, soft: number): N => {
    const a = c.abs()
    const row = pulse(y, COACH.winLow, COACH.winHigh, float(soft))
    const inside = pulse(a, -1, COACH.bays * COACH.bay / 2, w)
    const wins = comb(c.add(COACH.bay * 4.5).add(COACH.bay / 4 + COACH.win / 2 - slim / 2), COACH.bay / 2, COACH.win - slim, w).mul(inside).mul(row)
    const door = pulse(a, COACH.door - COACH.doorWide / 2 + slim / 2, COACH.door + COACH.doorWide / 2 - slim / 2, w).mul(pulse(y, COACH.floor, COACH.doorTop, float(soft)))
    return wins.add(door)
  }
  const across = Math.tan(-SUN_SIDE) * COACH.half * 2
  const past = Fn(([p]: N[]) => {
    const q = p.sub(vec3(u.nose, RAIL_Y, TRACK_Z)).toVar()
    const flat = u.dir.z.negate().max(0.05)
    const out = float(1).toVar()
    // Where the ray crosses the two sides. Points beyond a side never cross it.
    const tn = q.z.sub(COACH.half).div(flat)
    const tf = q.z.add(COACH.half).div(flat)
    const coach = (x: N) => fract(x.add(LOCO + 0.5).negate().div(COACH.pitch)).sub(0.5).mul(COACH.pitch)
    const riding = float(1).sub(smoothstep(2.5, 2.9, q.z))
    const along = q.xy.add(u.dir.xy.mul(tn.max(0)))
    const mid = q.xy.add(u.dir.xy.mul(q.z.div(flat)))
    const far = q.xy.add(u.dir.xy.mul(tf))
    // Out on the grass the end of the shadow is soft. Whoever leans out past the last carriage is in the sun at once.
    const present = mix(pulse(mid.x, -LENGTH, 0, float(1.2)), pulse(mid.x, 0.8 - LENGTH, 0, float(0.3)), riding)
    const loco = smoothstep(-LOCO - 0.4, -LOCO, mid.x)
    // Seen from the ground everything has already smeared: a shadow that flickers is not a shadow anybody remembers.
    const w = float(1.7)
    const c = coach(mid.x)
    const soft = q.z.mul(0.012).add(0.12)
    const body = pulse(mid.y, 1.02, COACH.roof, soft)
    const gap = pulse(c.abs(), COACH.body / 2 - 0.25, COACH.pitch, w).mul(0.62)
    const panes = wall(c, mid.y, w, across, 0.25).mul(0.85).add(gap)
    const boxes = pulse(mid.y, 0.05, 1.02, soft)
    const bogie = pulse(c.abs(), 5.4, 9.1, w)
    const under = mix(float(0.5), float(0.08), bogie)
    const blurred = float(1).sub(body.mul(float(1).sub(panes))).sub(boxes.mul(float(1).sub(under))).clamp(0, 1)
    const blurredLoco = float(1).sub(pulse(mid.y, 0.1, 3.9, soft).mul(0.97)).clamp(0, 1)
    // Riding along with it the openings are crisp.
    const e = float(0.05)
    const near = tn.greaterThan(0).select(max(wall(coach(along.x), along.y, e, 0, 0.04), smoothstep(COACH.roof, COACH.roof + 0.1, along.y)), float(1))
    const other = max(wall(coach(far.x), far.y, e, 0, 0.04), smoothstep(COACH.roof, COACH.roof + 0.1, far.y))
    const low = smoothstep(COACH.floor - 0.1, COACH.floor - 0.4, q.y)
    const sharp = mix(near.mul(other), blurred, low)
    const t = mix(mix(blurred, sharp, riding), mix(blurredLoco, float(0.04), riding), loco)
    out.assign(mix(float(1), t, present.mul(smoothstep(-COACH.half - 0.1, -COACH.half + 0.1, q.z))))
    return out
  })

  // --- dome
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2600, 48, 32), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false }))
  {
    const dir = positionWorld.sub(cameraPosition).normalize()
    const h = dir.y.max(0)
    const at = dir.xz.div(h.add(0.11))
    const slow = uTime.mul(0.0016)
    const streak = vec2(at.x.mul(0.42).add(at.y.mul(0.1)).add(slow), at.y.mul(1.35))
    const warp = mx_noise_float(streak.mul(0.8).add(7.3))
    const f1 = mx_noise_float(streak.add(warp.mul(0.6)))
    const f2 = mx_noise_float(streak.mul(2.7).add(warp.mul(1.6)).add(3.1))
    const f3 = mx_noise_float(streak.mul(7.1).add(f1.mul(1.2)))
    const f4 = mx_noise_float(streak.mul(19).add(f2))
    const mass = f1.mul(0.55).add(f2.mul(0.27)).add(f3.mul(0.13)).add(f4.mul(0.06))
    const cover = smoothstep(-0.02, 0.42, mass.add(0.03)).mul(smoothstep(0.015, 0.1, h)).mul(smoothstep(0.75, 0.3, h).mul(0.75).add(0.25))
    const mu = dot(dir, u.dir).max(0)
    const thick = smoothstep(0.1, 0.5, mass)
    const lit = mix((u.cloud as N).mul(pow(mu, 3).mul(1.5).add(0.62)), (u.horizon as N).mul(0.42).add((u.zenith as N).mul(0.5)), thick.mul(float(0.85).sub(pow(mu, 8).mul(0.5))))
    let c: N = mix(sky(dir), lit, cover.mul(0.72))
    // stars: one per cell, never two alike
    const cell = dir.mul(170)
    const id = floor(cell)
    const r = fract(vec3(dot(id, vec3(127.1, 311.7, 74.7)), dot(id, vec3(269.5, 183.3, 246.1)), dot(id, vec3(113.5, 271.9, 124.6))).sin().mul(43758.5453))
    const star = smoothstep(0.16, 0.02, fract(cell).sub(r.mul(0.6).add(0.2)).length()).mul(smoothstep(0.965, 1, r.x)).mul(r.y.mul(r.y).add(0.12))
    c = c.add(vec3(0.75, 0.85, 1).mul(star).mul(u.stars).mul(smoothstep(0.03, 0.35, h)).mul(float(1).sub(cover)).mul(0.5))
    const disc = smoothstep(0.99988, 0.999935, dot(dir, u.dir)).mul(float(1).sub(cover.mul(0.6)))
    c = c.add((u.sun as N).mul(9).mul(disc).mul(u.disc))
    ;(dome.material as any).colorNode = c
  }
  dome.renderOrder = -10
  dome.frustumCulled = false
  dome.onBeforeRender = (_r, _s, cam) => { dome.position.setFromMatrixPosition(cam.matrixWorld); dome.updateMatrixWorld() }
  scene.add(dome)

  {
    const to = positionWorld.sub(cameraPosition)
    const far = to.length()
    const dir = to.div(far)
    const level = vec3(dir.x, dir.y.max(0.012), dir.z).normalize()
    // Haze lies low, so the hills stand in it to their knees.
    const lying = exp(positionWorld.y.max(0).mul(-0.012)).mul(0.65).add(0.35)
    const amount = float(1).sub(exp(far.mul(u.haze).mul(lying).negate()))
    ;(scene as any).fogNode = (fog as any)(sky(level), amount)
  }

  const light = new THREE.DirectionalLight(0xffffff, 1)
  light.castShadow = true
  light.shadow.mapSize.set(2048, 2048)
  Object.assign(light.shadow.camera, { left: -26, right: 24, top: 12, bottom: -9, near: 1, far: 150 })
  light.shadow.bias = -0.0006
  // Everything but the visitor's own hand, which has a sun of its own. (Layer 0 alone would mean 'whatever the camera sees'.)
  light.shadow.camera.layers.enable(OWN + 1)
  light.shadow.normalBias = 0.03
  light.shadow.radius = 2.5
  scene.add(light, light.target)
  // The train's shadow is worked out, not drawn, so it belongs to the light itself: every material sees it, the hand too.
  // After sunset the same light, from the same side, is the train's: what its windows throw on the grass as it goes by.
  // Every window has long since smeared into the next. What is left is one slow breath for each carriage.
  const spill = Fn(([p]: N[]) => {
    const q = p.sub(vec3(u.nose, RAIL_Y, TRACK_Z)).toVar()
    const c = fract(q.x.add(LOCO + 0.5).negate().div(COACH.pitch)).sub(0.5).mul(COACH.pitch).abs()
    const rake = pulse(q.x, -LENGTH, -LOCO - 0.5, float(3))
    const body = smoothstep(COACH.pitch / 2 + 0.6, COACH.pitch / 2 - 3.6, c).mul(0.8).add(0.2)
    const d = q.z.sub(COACH.half).max(0)
    const near = smoothstep(-0.2, 2.6, d).mul(0.75).add(0.25).div(d.mul(d).mul(0.02).add(1))
    return rake.mul(body).mul(near).mul(smoothstep(0, 0.4, q.z))
  })
  ;(light as any).colorNode = (u.sun as N).mul((past as any)(positionWorld)).add(vec3(1, 0.66, 0.32).mul(u.lamp).mul((spill as any)(positionWorld)))

  const fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1)
  scene.add(fill)
  const front = new THREE.DirectionalLight(0xffffff, 1)
  front.position.set(0.32, 0.3, 1)
  front.updateMatrixWorld(); front.target.updateMatrixWorld()

  const mixv = (a: number[], b: number[], k: number, to: THREE.Vector3) => to.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k)
  const c = new THREE.Vector3()
  const self: Air = {
    evening: 0, sunDir: u.dir, sunColor: u.sun, zenith: u.zenith, horizon: u.horizon, glow: u.glow, earth: u.earth, nose: u.nose, disc: u.disc, lamp: u.lamp, light, fill, front, face: 1, exposure: 1,
    sky, past: past as any,
    pastEye(nose) {
      const s = u.dir.value as THREE.Vector3
      const t = -TRACK_Z / Math.max(0.05, -s.z)
      const x = s.x * t - nose
      const y = 1.6 + s.y * t - RAIL_Y
      if (x > 0 || x < -LENGTH || y > COACH.roof) return 1
      if (x > -LOCO) return 0.02
      const m = -(x + LOCO + 0.5) / COACH.pitch
      const k = Math.abs(m - Math.floor(m) - 0.5) * COACH.pitch
      return k > COACH.door - 0.6 ? 0.75 : 0.22
    },
    step(evening) {
      self.evening = evening
      const i = Math.max(0, Math.min(MOODS.length - 2, Math.floor(evening)))
      const k = Math.max(0, Math.min(1, evening - i))
      const a = MOODS[i], b = MOODS[i + 1]
      const h = (a.height + (b.height - a.height) * k) * deg
      u.dir.value.set(Math.sin(SUN_SIDE) * Math.cos(h), Math.sin(h), -Math.cos(SUN_SIDE) * Math.cos(h))
      mixv(a.sun, b.sun, k, u.sun.value)
      // The last of the sun goes out as it touches the ground, not over the whole evening.
      const up = Math.max(0, Math.min(1, (h / deg + 0.3) / 1.6))
      if (b.height < 0) u.sun.value.fromArray(a.sun).multiplyScalar(up)
      mixv(a.zenith, b.zenith, k, u.zenith.value)
      mixv(a.horizon, b.horizon, k, u.horizon.value)
      mixv(a.glow, b.glow, k, u.glow.value)
      mixv(a.earth, b.earth, k, u.earth.value)
      mixv(a.cloud, b.cloud, k, u.cloud.value)
      u.haze.value = a.haze + (b.haze - a.haze) * k
      u.stars.value = a.stars + (b.stars - a.stars) * k
      self.exposure = a.exposure + (b.exposure - a.exposure) * k
      const s = u.sun.value
      light.color.setRGB(s.x, s.y, s.z)
      light.intensity = 1
      light.visible = true
      light.position.copy(u.dir.value).multiplyScalar(70).add(c.set(-6, 1.5, -6))
      if (light.position.y < 1.5) light.position.y = 1.5
      if (h < -deg) light.position.y = 1.5 + Math.min(1, (-h / deg - 1) / 2) * 17
      light.target.position.set(-6, 1.5, -6)
      // Sky from above, lit ground from below, both already measured in the palette.
      const z = u.zenith.value, o = u.horizon.value, e = u.earth.value
      // Eyes get used to the dark: after sunset the field is dim, never gone.
      const much = 2.6 * (1 + 2.6 * Math.max(0, Math.min(1, (evening - 1.3) / 1.7)))
      fill.color.setRGB((z.x * 0.6 + o.x * 0.4) * much, (z.y * 0.6 + o.y * 0.4) * much, (z.z * 0.6 + o.z * 0.4) * much)
      const l = u.lamp.value
      front.color.setRGB(s.x * 0.105 + o.x * much * 0.16 + l * 0.3, s.y * 0.105 + o.y * much * 0.16 + l * 0.2, s.z * 0.105 + o.z * much * 0.16 + l * 0.1).multiplyScalar(self.face)
      fill.groundColor.setRGB(e.x * much, e.y * much, e.z * much)
    },
  }
  self.step(0)
  return self
}
