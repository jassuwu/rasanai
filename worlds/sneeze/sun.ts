import * as THREE from 'three/webgpu'
import {
  Fn, If, Loop, cameraPosition, cameraProjectionMatrixInverse, cameraWorldMatrix, dot, exp, float, fract, getViewPosition, interleavedGradientNoise,
  max, min, mix, positionWorld, pow, screenCoordinate, screenUV, smoothstep, texture3D, uniform, vec2, vec3, vec4,
} from 'three/tsl'
import { clamp, random } from '@core/feel'
import type { Buffers } from '@core/stage'

/** One clear window among drawn blinds, one low sun. Everything bright in the room comes through here, until the next blind goes up. */
export const WALL = 5
export const PANE = 5.2
export const WINDOW = { z: -8.95, half: 0.85, sill: 2.85, spring: 5.05 }
/** how far down the wall the next window is */
export const BAY = 3.1
export const SUN = new THREE.Vector3(0.539, 0.342, -0.77).normalize()
export const SUN_COLOR = new THREE.Color('#ffdcae')

/** `swell` is the beam as a nose feels it: at the top of a sneeze it reaches further than the window allows. */
export const sun = {
  power: uniform(26),
  swell: uniform(0),
  /** how far the blind of the next window has gone up, 0 to 1 */
  open: uniform(0),
  dust: uniform(0.6),
  /** thickness of the air itself, after everything in the room has been thrown into it */
  haze: uniform(0),
  drift: uniform(0),
  frame: uniform(0),
}

const L = vec3(SUN.x, SUN.y, SUN.z)

/** How much of the sun a point can see through that window, with the soft edges a half-degree sun gives. */
export const sunMask = /*@__PURE__*/ Fn(([p, soft]: any[]) => {
  const t = max(float(PANE).sub(p.x).div(L.x), 0)
  const q = p.add(L.mul(t))
  const r = t.mul(0.0047).add(0.004).add(soft)
  const own = q.z.sub(WINDOW.z), y = q.y
  const next = own.lessThan(-BAY / 2)
  const x = next.select(own.add(BAY), own)
  const g: any = next.select(float(0), sun.swell)
  const blind = next.select(smoothstep(r, r.negate(), y.sub(WINDOW.sill).sub(sun.open.mul(WINDOW.spring + WINDOW.half - WINDOW.sill))).mul(sun.open.mul(20).min(1)), 1)
  // The near edge is the one that crosses the reader's face, so only that one moves.
  const over = max(y.sub(WINDOW.spring), 0)
  const cx = x.sub(g.mul(0.5))
  const side = vec2(cx, over).length().sub(g.mul(0.5)).sub(WINDOW.half)
  const inside = smoothstep(r, r.negate(), side).mul(smoothstep(r.negate(), r, y.sub(WINDOW.sill)))
  const bar = (d: any, half: any) => smoothstep(float(half).sub(r), float(half).add(r), d.abs()).mul(min(r.div(half), 1).mul(0.0).add(1))
  const thin = (d: any, w: number) => float(1).sub(float(1).sub(smoothstep(0, r.add(w), d.abs())).mul(min(float(w * 1.6).div(r.add(w)), 1)))
  const rows = fract(y.sub(WINDOW.sill).div(0.55).add(0.5)).sub(0.5).mul(0.55)
  const col = x.abs().sub(0.43)
  const bars = bar(x, 0.035).mul(bar(y.sub(WINDOW.spring), 0.045)).mul(thin(rows, 0.016)).mul(thin(col, 0.016))
  return inside.mul(blind).mul(mix(bars, 1, g.mul(1.4).min(0.8)))
})

/** Old glass is never flat: slow bright ripples in whatever it lets through. */
export const oldGlass = /*@__PURE__*/ Fn(([p]: any[]) => {
  const t = max(float(PANE).sub(p.x).div(L.x), 0)
  const q = p.add(L.mul(t))
  const a = q.z.mul(9).add(q.y.mul(3.1).sin().mul(1.7)).sin()
  const b = q.y.mul(7.3).add(q.z.mul(5.3).sin().mul(1.3)).sin()
  return a.mul(b).mul(0.16).add(a.add(b).mul(0.05)).add(0.95)
})

export function sunAt(p: THREE.Vector3) {
  const t = Math.max(0, (PANE - p.x) / SUN.x)
  const z = p.z + SUN.z * t, y = p.y + SUN.y * t
  const r = t * 0.0047 + 0.02, g = sun.swell.value
  const s = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k) }
  const side = Math.hypot(z - WINDOW.z - g * 0.5, Math.max(0, y - WINDOW.spring)) - g * 0.5 - WINDOW.half
  return (1 - s(-r, r, side)) * s(-r, r, y - WINDOW.sill)
}

export function sunlight(scene: THREE.Scene) {
  const light = new THREE.DirectionalLight(SUN_COLOR, 1)
  ;(light as any).colorNode = vec3(SUN_COLOR.r, SUN_COLOR.g, SUN_COLOR.b).mul(sun.power).mul(sunMask(positionWorld, 0)).mul(oldGlass(positionWorld))
  // The window mask does the walls. The map only has to hold what stands inside the beam, so it can be tight and sharp.
  const mid = new THREE.Vector3(0.35, 1.1, -2.6)
  light.position.copy(mid).addScaledVector(SUN, 9)
  light.target.position.copy(mid)
  light.castShadow = true
  light.shadow.mapSize.set(2048, 2048)
  const c = light.shadow.camera
  c.left = -2.1; c.right = 2.1; c.top = 2.4; c.bottom = -2.4; c.near = 0.5; c.far = 20
  light.shadow.bias = -0.0006
  light.shadow.normalBias = 0.006
  light.shadow.radius = 2.4
  scene.add(light, light.target)
  return light
}

let noise: THREE.Data3DTexture | null = null
/** 32 cubed, seamless, four octaves in four channels. */
export function noise3() {
  if (noise) return noise
  const n = 32
  const data = new Uint8Array(n * n * n * 4)
  const rnd = random(77)
  for (let c = 0; c < 4; c++) {
    const cells = [4, 8, 16, 5][c]
    const grid = new Float32Array(cells ** 3)
    for (let i = 0; i < grid.length; i++) grid[i] = rnd()
    const at = (x: number, y: number, z: number) => grid[((x % cells) * cells + (y % cells)) * cells + (z % cells)]
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
      const f = [i, j, k].map((v) => (v / n) * cells)
      const b = f.map(Math.floor)
      const w = f.map((v, a) => { const t = v - b[a]; return t * t * (3 - 2 * t) })
      let v = 0
      for (let o = 0; o < 8; o++) {
        const d = [o & 1, (o >> 1) & 1, (o >> 2) & 1]
        v += at(b[0] + d[0], b[1] + d[1], b[2] + d[2]) * d.reduce((s, e, a) => s * (e ? w[a] : 1 - w[a]), 1)
      }
      data[((k * n + j) * n + i) * 4 + c] = v * 255
    }
  }
  noise = new THREE.Data3DTexture(data, n, n, n)
  noise.format = THREE.RGBAFormat
  noise.minFilter = noise.magFilter = THREE.LinearFilter
  noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping
  noise.needsUpdate = true
  return noise
}

/** The shaft itself, marched only where a ray is inside it, plus the haze that hangs in the whole room after the big one. */
export function beam(scene: THREE.Scene, g: Buffers, shadowMap: { node: any; matrix: any }) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide, fog: false })
  m.blending = THREE.CustomBlending
  m.blendSrc = THREE.OneFactor
  m.blendDst = THREE.OneMinusSrcAlphaFactor
  const tex = noise3()
  const air = (p: any) => {
    const w = p.mul(vec3(0.21, 0.16, 0.21)).add(vec3(0, sun.drift.mul(-0.012), sun.drift.mul(0.02)))
    const a = texture3D(tex, w, 0)
    const b = texture3D(tex, p.mul(0.93).add(vec3(sun.drift.mul(0.03), sun.drift.mul(-0.02), 0)), 0)
    const c = texture3D(tex, p.mul(0.37).sub(vec3(sun.drift.mul(0.05), 0, sun.drift.mul(0.04))), 0)
    const calm = a.r.mul(0.7).add(b.g.mul(0.5)).add(0.35)
    const wild = smoothstep(0.35, 0.72, c.g.mul(0.6).add(b.b.mul(0.25)).add(a.r.mul(0.2))).mul(2.4).add(0.25)
    return mix(calm, wild, sun.haze.min(1).mul(0.8))
  }
  m.colorNode = Fn(() => {
    const depth = g.depth.sample(screenUV).r
    const view = getViewPosition(screenUV, depth, cameraProjectionMatrixInverse)
    const world = cameraWorldMatrix.mul(vec4(view, 1)).xyz
    const ro = cameraPosition
    const to = world.sub(ro)
    const far = to.length().min(24).toVar()
    const rd = to.div(to.length())
    // Slide everything back along the sun onto the window: inside the beam becomes inside a rectangle.
    const o = vec2(ro.z.add(L.z.div(L.x).mul(float(PANE).sub(ro.x))), ro.y.add(L.y.div(L.x).mul(float(PANE).sub(ro.x))))
    const d = vec2(rd.z.sub(L.z.div(L.x).mul(rd.x)), rd.y.sub(L.y.div(L.x).mul(rd.x)))
    const safe = d.abs().max(1e-4).mul(d.greaterThanEqual(0).select(vec2(1), vec2(-1)))
    const lo = vec2((sun.open.sign() as any).mul(-BAY).add(WINDOW.z - WINDOW.half - 0.1), WINDOW.sill - 0.1).sub(o).div(safe)
    const hi = vec2(sun.swell.add(WINDOW.z + WINDOW.half + 0.1), WINDOW.spring + WINDOW.half + 0.1).sub(o).div(safe)
    const near2 = min(lo, hi), far2 = max(lo, hi)
    const wall = rd.x.greaterThan(1e-4).select(float(PANE).sub(ro.x).div(rd.x), float(99))
    const t0 = max(max(near2.x, near2.y), 0.02).toVar()
    const t1 = min(min(min(far2.x, far2.y), far), wall).toVar()
    const jitter = fract(interleavedGradientNoise(screenCoordinate.xy.add(sun.frame.mul(vec2(5.588, 3.239)))).add(sun.frame.mul(0.618034)))
    const sum = float(0).toVar()
    const steps = 14
    const step = max(t1.sub(t0), 0).div(steps).toVar()
    // most of the picture looks past it
    If(t1.greaterThan(t0), () => Loop(steps, ({ i }: any) => {
      const p = ro.add(rd.mul(t0.add(step.mul(float(i).add(jitter)))))
      const s = shadowMap.matrix.mul(vec4(p, 1)).toVar()
      const blocked = shadowMap.node.sample(vec2(s.x, s.y.oneMinus())).compare(s.z.sub(0.0012))
      const within = s.x.greaterThan(0.002).and(s.x.lessThan(0.998)).and(s.y.greaterThan(0.002)).and(s.y.lessThan(0.998)).and(s.z.lessThan(1))
      sum.addAssign(sunMask(p, 0.03).mul(within.select(blocked, 1)).mul(air(p)))
    }))
    const c = dot(rd, L)
    const phase = float(1 - 0.62 * 0.62).div(pow(float(1 + 0.62 * 0.62).sub(c.mul(2 * 0.62)), 1.5)).mul(0.36).add(0.32)
    const lit = sum.mul(step).mul(phase).mul(sun.dust.mul(0.0068).add(sun.haze.mul(0.024)))
    const shaft = vec3(SUN_COLOR.r, SUN_COLOR.g, SUN_COLOR.b).mul(lit).mul(sun.power.mul(0.42))
    // thick air: everything loses contrast with distance, and takes on the colour of the light
    const fog = float(0).toVar()
    If(sun.haze.greaterThan(0.0005), () => {
      const mid = ro.add(rd.mul(far.mul(jitter.mul(0.6).add(0.2))))
      fog.assign(float(1).sub(exp(far.mul(sun.haze).mul(-0.07).mul(air(mid).mul(0.6).add(0.45)))))
    })
    const glow = vec3(0.2, 0.142, 0.086).mul(c.mul(0.5).add(0.5).pow(3).mul(1.7).add(0.42))
    return vec4(shaft.add(glow.mul(fog)), fog)
  })() as any
  m.opacityNode = null
  ;(m as any).fragmentNode = m.colorNode
  const box = new THREE.Mesh(new THREE.SphereGeometry(30, 8, 6), m)
  box.frustumCulled = false
  box.renderOrder = 50
  scene.add(box)
  return box
}
