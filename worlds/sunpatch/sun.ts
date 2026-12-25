/**
 * One function decides how much light reaches a point: follow the ray back to the window and ask what it crosses.
 * Floor, air, dust, fur and eyelids all ask the same question, so they can never disagree about where the edge is.
 */
import * as THREE from 'three/webgpu'
import {
  Fn, If, abs, add, dot, float, floor, interleavedGradientNoise, ivec2, max, mix, normalWorld, positionWorld, round, screenCoordinate, sin,
  smoothstep, step, texture, uniform, vec2, vec3, vec4, vogelDiskSample,
} from 'three/tsl'
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js'
import { clamp, lerp, smooth } from '@core/feel'
import type { Stage } from '@core/stage'
import type { Sky } from './sky.ts'

THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init())

/** The window, in metres. The wall's inner face is z = 0 and outside is negative. */
export const W = {
  x0: -0.64, x1: 0.64, y0: 0.24, y1: 2.6, sash: -0.17, frame: 0.055, mullion: 0.085, bar: 0.026, rows: 4,
  curtain: 0.085, hem: 0.56,
}
export const GLASS_ROW = (W.y1 - W.y0 - W.frame * 2) / W.rows

export const light = {
  L: uniform(new THREE.Vector3(-0.3, 0.6, -0.75).normalize()),
  spread: uniform(0.0067),
  beam: uniform(new THREE.Color(10, 8, 6)),
  sky: uniform(new THREE.Color(0.5, 0.7, 1)),
  /** Metres the curtain's hem has blown into the room and sideways. */
  breeze: uniform(0),
  sway: uniform(0),
  frame: uniform(0),
  /** The bulb in the hall, on after dark. */
  hall: uniform(new THREE.Color(0, 0, 0)),
  /** 1 under the moon: too dim for the eye to see colour in the boards, so they go silver. */
  silver: uniform(0),
  night: uniform(0),
  /** How much the lit floor in front of you lights what sits on it. */
  near: uniform(0.03),
}
const { L, spread } = light

/** The stretch of window the leaf picture covers. */
export const LEAF = { x0: -0.8, y0: 0.1, w: 1.6, h: 2.7 }
export const leafTexture = { node: null as any }

const cut = (d: any, r: any) => smoothstep(r.negate(), r, d)
const strip = (d: any, w: number, r: any) => cut(d.add(w / 2), r).sub(cut(d.sub(w / 2), r))

/** How far along the pleats: 0 in a valley, 1 on a ridge. The cloth and its shadow share it. */
export const pleat = (x: any, y: any) => {
  const lean = x.add(sin(y.mul(1.7).add(0.6)).mul(0.012)).add(light.sway.mul(y.sub(2.7).mul(-0.42)))
  return sin(lean.mul(58)).mul(0.5).add(sin(lean.mul(91).add(1.3)).mul(0.28)).add(sin(lean.mul(27).add(2)).mul(0.22)).mul(0.5).add(0.5)
}
export const curtainEdge = (y: any) => float(-0.27).add(sin(y.mul(2.1).add(0.4)).mul(0.035)).add(y.sub(2.7).mul(-0.42).mul(light.sway))
export const hemLine = (x: any) => float(W.hem).add(sin(x.mul(19).add(0.5)).mul(0.008)).add(x.mul(0.035)).add(light.breeze.abs().mul(0.12))

/** 0..1 for a point in the room. `parts` leaves things out for the few surfaces that need it. */
export const through = (p: any, parts: { curtain?: boolean | 'plain'; leaves?: 'fine' | 'soft' | false; glass?: boolean } = {}) => {
  const back = L.z.negate()
  const tSash = max(p.z.sub(W.sash), 0).div(back)
  const q = p.xy.add(L.xy.mul(tSash))
  const r = tSash.mul(spread).max(0.0012)
  const f = W.frame
  const m = W.mullion / 2
  const cols = cut(q.x.sub(W.x0 + f), r).mul(cut(float(-m).sub(q.x), r)).add(cut(q.x.sub(m), r).mul(cut(float(W.x1 - f).sub(q.x), r)))
  const up = q.y.sub(W.y0 + f)
  const k = round(up.div(GLASS_ROW)).clamp(1, W.rows - 1)
  const rows = cut(up, r).mul(cut(float(W.y1 - f).sub(q.y), r)).mul(strip(up.sub(k.mul(GLASS_ROW)), W.bar, r).oneMinus())
  let t: any = cols.mul(rows)

  // The deep hole in the wall cuts the light a second time, sharper because it is nearer.
  const tWall = max(p.z, 0).div(back)
  const o = p.xy.add(L.xy.mul(tWall))
  const r2 = tWall.mul(spread).max(0.0012)
  t = t.mul(cut(o.x.sub(W.x0 - 0.01), r2)).mul(cut(float(W.x1 + 0.01).sub(o.x), r2)).mul(cut(o.y.sub(W.y0 - 0.03), r2)).mul(cut(float(W.y1 + 0.01).sub(o.y), r2))

  if (parts.curtain !== false) {
    const inside = p.z.sub(W.curtain)
    const tc = max(inside, 0).div(back)
    const c = p.xy.add(L.xy.mul(tc))
    const rc = tc.mul(spread).max(0.0015)
    const hem = c.y.sub(hemLine(c.x))
    const panel = cut(curtainEdge(c.y).sub(c.x), rc).max(cut(c.x.sub(0.56), rc)).mul(cut(hem, rc)).mul(smoothstep(-0.01, 0.01, inside))
    // Two layers where the hem is turned up, and more thread per ray on the steep sides of a pleat.
    const cloth = (parts.curtain === 'plain' ? float(0.16) : mix(0.085, 0.235, pleat(c.x, c.y))).mul(cut(float(0.055).sub(hem), rc.add(0.002)).mul(0.45).oneMinus())
    t = t.mul(mix(1, cloth, panel))
  }
  if (parts.leaves !== false && leafTexture.node) {
    const w = o.sub(vec2(LEAF.x0, LEAF.y0)).div(vec2(LEAF.w, LEAF.h))
    const leaf = leafTexture.node.sample(vec2(w.x, w.y.oneMinus())).level(0)
    if (parts.leaves === 'soft') t = t.mul(leaf.a)
    else t = t.mul(mix(leaf.r, leaf.g, smoothstep(0.5, 3.6, tWall))).mul(leaf.b)
  }
  if (parts.glass !== false) {
    // Old glass is not flat. It gathers the light a little, more the further it travels.
    const g = sin(q.x.mul(31).add(sin(q.y.mul(7).add(q.x.mul(5))).mul(2.1))).mul(sin(q.y.mul(23).add(sin(q.x.mul(11)).mul(1.6))))
    t = t.mul(g.mul(tSash.mul(0.045).min(0.11)).add(0.95))
  }
  return t
}

/** The wall on the left, which the first sun of the day finds before it finds the floor. */
const WALL = -2.55
const lamplight = new THREE.Color(0.36, 0.28, 0.24), moonlight = new THREE.Color(0.44, 0.44, 0.47), tone = new THREE.Color()

/** Where the hall bulb hangs, and the gap the door leaves it. */
export const HALL = { x: 3.45, y: 1.75, z: 4.5, door: 2.35, z0: 3.74, z1: 3.9, top: 2.03 }
/** 0..1: how much of the bulb a point in the room can see past the door. */
export const hallway = (p: any) => {
  const k = float(HALL.x - HALL.door).div(max(float(HALL.x).sub(p.x), 0.05))
  const z = mix(float(HALL.z), p.z, k), y = mix(float(HALL.y), p.y, k)
  const r = k.oneMinus().mul(0.034).add(0.003)
  return cut(z.sub(HALL.z0), r).mul(cut(float(HALL.z1).sub(z), r)).mul(cut(float(HALL.top).sub(y), r)).max(step(HALL.door, p.x))
}

/** The same question on the CPU, for the head: window and cloth only, leaves are asked separately. */
export function throughCpu(x: number, y: number, z: number, l: THREE.Vector3, soft: number, widen = 0) {
  const t = (z - W.sash) / -l.z
  const qx = x + l.x * t, qy = y + l.y * t
  const r = t * soft + widen
  const c = (d: number) => smooth(d, -r, r)
  const f = W.frame, m = W.mullion / 2
  const cols = c(qx - W.x0 - f) * c(-m - qx) + c(qx - m) * c(W.x1 - f - qx)
  const up = qy - W.y0 - f
  const k = Math.min(W.rows - 1, Math.max(1, Math.round(up / GLASS_ROW)))
  const d = up - k * GLASS_ROW
  const rows = c(up) * c(W.y1 - f - qy) * (1 - (c(d + W.bar / 2) - c(d - W.bar / 2)))
  const tc = (z - W.curtain) / -l.z
  const cx = x + l.x * tc, cy = y + l.y * tc
  const panel = Math.max(c(-0.27 - cx), c(cx - 0.56)) * c(cy - W.hem)
  return cols * rows * (1 - panel * 0.85)
}

/**
 * Contact is crisp, distance is soft: look for what blocks the sun, then blur by how far away it is.
 * Most of the room cannot see the sun through the window anyway, and is spared the question.
 */
const EXTENT = 3.6, DEPTH = 7
const contactHardening = (map: any, shadowCoord: any, size: number, p: any, phi: any, tap: (at: any) => any) => {
  const seen = float(1).toVar()
  const hole = p.xy.add(L.xy.mul(max(p.z, 0).div(L.z.negate()))).sub(vec2((W.x0 + W.x1) / 2, (W.y0 + W.y1) / 2)).abs() as any
  ;(If as any)(hole.x.lessThan((W.x1 - W.x0) / 2 + 0.04).and(hole.y.lessThan((W.y1 - W.y0) / 2 + 0.06)), () => {
  const search = spread.mul(0.55 / EXTENT).max(3 / size)
  let sum: any = float(0)
  let hits: any = float(0)
  for (let i = 0; i < 6; i++) {
    const at = shadowCoord.xy.add((vogelDiskSample as any)(i, 6, phi).mul(search))
    const z = (map as any).load(ivec2((floor(at.mul(size)) as any).clamp(0, size - 1))).r
    const near = z.lessThan(shadowCoord.z.sub(0.0004)).select(1, 0)
    sum = sum.add(z.mul(near))
    hits = hits.add(near)
  }
  const gap = shadowCoord.z.sub(sum.div(hits.max(1))).max(0).mul(DEPTH)
  const radius = gap.mul(spread).div(EXTENT).max(0.9 / size)
  const taps: any[] = []
  for (let i = 0; i < 7; i++) taps.push(tap(shadowCoord.xy.add((vogelDiskSample as any)(i, 7, phi).mul(radius))))
  seen.assign(hits.lessThan(0.5).select(float(1), (add as any)(...taps).div(7)))
  })
  return seen
}
const perPixel = Fn(({ depthTexture, shadowCoord, shadow }: any) => contactHardening(
  texture(depthTexture), shadowCoord, shadow.mapSize.x, positionWorld, interleavedGradientNoise(screenCoordinate.xy.add(light.frame.mul(5.588))).mul(6.28318),
  (at) => (texture(depthTexture, at) as any).compare(shadowCoord.z),
))

/** What a compute shader needs to ask the same questions. Both are there once the light is. */
export const source = { key: null as THREE.DirectionalLight | null, soft: null as ((p: any, n: any) => any) | null }
/** The window as a soft box: where it is, how big, how bright. */
export const PANE = { at: [0.06, (W.y0 + W.y1) / 2, -0.02] as const, w: W.x1 - W.x0 - 0.14, h: W.y1 - W.y0 - 0.1, gain: 0.8 }
/** Shadow at a point of the room. Compute shaders may read a picture but not compare against it, so that is done by hand. */
export const shadowOn = (p: any, n: any, phi: any) => {
  const { shadow } = source.key!, size = shadow.mapSize.x, map = texture(shadow.map!.depthTexture!) as any
  const c = (uniform(shadow.matrix) as any).mul(vec4(p.add(n.mul(shadow.normalBias)), 1)).xyz.toVar()
  const at = vec3(c.x, c.y.oneMinus(), c.z.add(shadow.bias)).toVar() as any
  return contactHardening(map, at, size, p, phi, (q) => map.load(ivec2((floor(q.mul(size)) as any).clamp(0, size - 1))).r.lessThan(at.z).select(0, 1))
}

export interface Sun {
  key: THREE.DirectionalLight
  /** Middle of the bright patch on the boards. */
  patch: THREE.Vector3
  /** What the lit boards give back, per unit of floor. */
  boards: THREE.Color
  /** Where a height on the window lands on the floor. */
  land(x: number, y: number, out?: THREE.Vector3): THREE.Vector3
  apply(s: Sky): void
  sky: Sky
}

export function sunlight(st: Stage, first: Sky): Sun {
  const { scene } = st
  const key = new THREE.DirectionalLight('#ffffff', 1)
  ;(key as any).colorNode = light.beam.mul(through(positionWorld))
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  const cam = key.shadow.camera
  cam.left = cam.bottom = -EXTENT / 2
  cam.right = cam.top = EXTENT / 2
  cam.near = 0.2
  cam.far = 0.2 + DEPTH
  key.shadow.bias = -0.0006
  key.shadow.normalBias = 0.0025
  ;(key.shadow as any).filterNode = perPixel
  source.key = key
  scene.add(key, key.target)

  // The patch lights the room from the floor up, and the window is a tall soft box.
  // Everything soft is one sum here instead of a light each: every extra light is paid for again in every material.
  const spot = uniform(new THREE.Vector3())
  const reach = uniform(0.5)
  const glow = uniform(new THREE.Color())
  const above = uniform(new THREE.Color()), below = uniform(new THREE.Color())
  const from = (at: any, x: any) => { const v = at.sub(x).toVar(), d2 = dot(v, v).max(0.01).toVar(); return { d2, dir: v.div(d2.sqrt()).toVar() } }
  const round = new THREE.AmbientLight('#ffffff', 1)
  const soft = source.soft = (x: any, n: any) => {
    const p = from(spot, x)
    let sum: any = mix(below, above, n.y.mul(0.5).add(0.5)).add((glow as any).mul(p.dir.y.negate().max(0)).mul(dot(n, p.dir).max(0)).div(p.d2.add(reach)))
    // After dark somebody has left the light on in the hall. It is what lets you read the room, and it is not where you want to be.
    const h = from(vec3(HALL.x, HALL.y, HALL.z), x)
    const aim = new THREE.Vector3(-1.7, 0.1, 1.05).sub(new THREE.Vector3(HALL.x, HALL.y, HALL.z)).normalize()
    const cone = smoothstep(Math.cos(0.42), Math.cos(0.17), dot(h.dir.negate(), vec3(aim.x, aim.y, aim.z)))
    const blade = hallway(x).mul(cone).mul(dot(n, h.dir).max(0)).mul(16).div(h.d2)
    // And what comes back off the wall it lands on.
    const e = from(vec3(-2.1, 0.55, 1.35), x)
    const ember = vec3(1, 0.86, 0.68).mul(dot(n, e.dir).max(0)).div(e.d2)
    return sum.add((light.hall as any).mul(ember.add(blade)))
  }
  ;(round as any).colorNode = Fn(() => soft(positionWorld, normalWorld))()
  const pane = new THREE.RectAreaLight('#ffffff', 1, PANE.w, PANE.h)
  pane.position.set(...PANE.at)
  pane.lookAt(PANE.at[0], PANE.at[1], 1)
  ;(pane as any).colorNode = light.sky.mul(PANE.gain)
  scene.add(pane, round)

  const s: Sun = {
    key, patch: new THREE.Vector3(), boards: new THREE.Color(), sky: first,
    land(x, y, out = new THREE.Vector3()) {
      const l = s.sky.toLight
      const t = y / l.y
      return out.set(x - l.x * t, 0, -l.z * t)
    },
    apply(sky) {
      s.sky = sky
      L.value.copy(sky.toLight)
      spread.value = sky.spread
      light.beam.value.copy(sky.beam)
      light.sky.value.copy(sky.sky)
      light.silver.value = sky.silver * 0.3
      light.night.value = sky.night
      const alt = Math.asin(sky.toLight.y)
      s.land(0.12, 1.28, s.patch)
      // What the camera cares about is near the lit boards, so the shadow map goes there.
      const focus = s.land(0.05, 1.1, new THREE.Vector3())
      // Very early the light has not come down to the floor yet.
      const wall = sky.toLight.x > 0 ? (0.05 - WALL) / sky.toLight.x : 99
      if (focus.x < WALL) focus.set(WALL, 1.1 - sky.toLight.y * wall, -sky.toLight.z * wall)
      focus.z = Math.min(focus.z, 3)
      key.target.position.copy(focus)
      key.position.copy(focus).addScaledVector(sky.toLight, 5)
      key.target.updateMatrixWorld()
      const far = s.land(0, W.y1)
      const near = s.land(0, W.y0)
      const long = Math.min(far.z, 5) - near.z
      const area = 1.05 * long
      // A low sun gives the boards little to give back. It gets some help, or the first look at an early morning is a grey one.
      const flux = lerp(Math.sin(alt) * 0.6 + 0.22, Math.sin(alt), sky.night) * 0.5 * area / Math.PI
      spot.value.set(Math.max(s.patch.x, WALL + 0.25), 0, (near.z + Math.min(far.z, 5)) / 2)
      reach.value = area / Math.PI * 0.55
      // Boards the eye sees as silver have to light the room like silver.
      glow.value.setRGB(0.42, 0.3, 0.13).lerp(lamplight, sky.night).lerp(moonlight, sky.silver).multiply(sky.beam)
      s.boards.copy(glow.value).multiplyScalar(Math.sin(alt))
      glow.value.multiplyScalar(flux * lerp(1.34, 1.12, sky.night))
      if (s.patch.x < WALL) {
        // A sunlit wall gives back more than old boards do, and less of it is red.
        const lit = clamp((WALL - s.patch.x) / 1.2)
        spot.value.z = lerp(spot.value.z, -sky.toLight.z * wall, lit)
        glow.value.lerp(tone.setRGB(0.62, 0.52, 0.4).multiply(sky.beam).multiplyScalar(sky.toLight.x * 0.1), lit)
      }
      above.value.setRGB(glow.value.r * 0.17 + sky.sky.r * 0.075, glow.value.g * 0.17 + sky.sky.g * 0.075, glow.value.b * 0.17 + sky.sky.b * 0.08)
      above.value.multiplyScalar(1.3 - sky.night * 0.3)
      below.value.copy(above.value).multiplyScalar(1.2)
    },
  }
  s.apply(first)
  st.tick(() => { light.frame.value = st.frame % 64 }, -90)
  return s
}
export const white = vec3(1)
