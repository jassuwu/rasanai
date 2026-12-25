// Light that several materials share: the window and its grille, what a shiny thing sees of the room, the waves on the
// oil and the net of light they throw on the iron.
import * as THREE from 'three/webgpu'
import {
  abs, cross, dFdx, dFdy, dot, exp, float, floor, Fn, fract, length, max, min, mix, normalize, positionLocal, positionWorld, pow, reflect, refract, sin,
  step, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl'
import { CURVE, DEPTH, pan, R, SUN, WALL_Z } from './dims'
import { noise2 } from './noise'
import { LEVEL_SCALE, N, oil, SIZE } from './oil'
export { bump, fbm2, hash21, noise2, perlin, worley } from './noise'

/** Like the built-in, but falling edges (a > b) are allowed, which WGSL leaves undefined. */
export const smoothstep = (a: any, b: any, x: any) => { const k: any = float(x).sub(a).div(float(b).sub(a)).clamp(0, 1); return k.mul(k).mul(float(3).sub(k.mul(2))) }

type Call = (...a: any[]) => any
export const WIN = { x0: -0.55, x1: 0.33, y0: 0.05, y1: 1.02, frame: 0.042 }
export const BARS = { x: -0.3165, step: 0.1085, r: 0.0052 }
export const RAILS = [0.145, 0.285, 0.86, 0.98]

export const u: Record<'panPos' | 'panInv' | 'panRot' | 'sunPan' | 'sunColor' | 'sun' | 'sky' | 'brown' | 'heat' | 'flame' | 'hasOil', any> = {
  panPos: uniform(new THREE.Vector3()),
  /** World to pan and back, rotation only. */
  panInv: uniform(new THREE.Matrix3()),
  panRot: uniform(new THREE.Matrix3()),
  sunPan: uniform(new THREE.Vector3(0, 1, 0)),
  sunColor: uniform(new THREE.Color('#ffba74')),
  sun: uniform(1),
  sky: uniform(1),
  brown: uniform(0),
  heat: uniform(0),
  flame: uniform(0),
  hasOil: uniform(1),
}
const m4 = new THREE.Matrix4()
const qi = new THREE.Quaternion()
const sv = new THREE.Vector3()
export function updateOptics() {
  u.panPos.value.copy(pan.pos)
  u.panRot.value.setFromMatrix4(m4.makeRotationFromQuaternion(pan.q))
  u.panInv.value.setFromMatrix4(m4.makeRotationFromQuaternion(qi.copy(pan.q).invert()))
  u.sunPan.value.copy(sv.copy(SUN).applyQuaternion(qi))
  u.brown.value = oil.brown
  u.heat.value = oil.shimmer
  u.hasOil.value = oil.volume > 1e-7 ? 1 : 0
}

// --- the window
/** 1 where the window is open to the sky, 0 behind frame and iron. `soft` in metres. */
export const windowMask: Call = Fn(([p, soft]: any) => {
  const s = max(soft, 0.0006)
  const edge = (v: any, a: number, b: number) => smoothstep(float(a).sub(s), float(a).add(s), v).mul(float(1).sub(smoothstep(float(b).sub(s), float(b).add(s), v)))
  const f = WIN.frame
  const mid = (WIN.x0 + WIN.x1) / 2
  let open: any = edge(p.x, WIN.x0 + f, WIN.x1 - f).mul(edge(p.y, WIN.y0 + f, WIN.y1 - f))
  open = open.mul(float(1).sub(edge(p.x, mid - 0.02, mid + 0.02)))
  const bar = abs(fract(p.x.sub(BARS.x).div(BARS.step).add(0.5)).sub(0.5)).mul(BARS.step)
  // A blurred bar still takes away the same light.
  const lost = (d: any, r: number) => float(1).sub(smoothstep(max(float(r).sub(s), 0), float(r).add(s), d)).mul(min(float(r).div(s.mul(0.8)), 1))
  open = open.mul(float(1).sub(lost(bar, BARS.r)))
  for (const y of RAILS) open = open.mul(float(1).sub(lost(abs(p.y.sub(y)), 0.0045)))
  return open
})
/** How much sun gets through the grille to this point in the world. */
export const sunThrough: Call = Fn(([p]: any) => {
  const t = p.z.sub(WALL_Z).div(-SUN.z)
  const at = p.add(vec3(SUN.x, SUN.y, SUN.z).mul(t))
  return windowMask(at.xy, t.mul(0.009))
})
export const skyColor: Call = Fn(([d]: any) => {
  const y = d.y.clamp(-0.2, 1)
  const low = vec3(1.35, 0.72, 0.36), mid = vec3(0.86, 0.72, 0.62), high = vec3(0.34, 0.46, 0.66)
  const glow = pow(max(dot(normalize(vec3(d.x, d.y.mul(0.6), d.z)), normalize(vec3(SUN.x, 0.25, SUN.z))), 0), 6)
  const trees = smoothstep(0.02, 0.2, y.add(noise2(vec2(d.x.mul(9), 3)).mul(0.16)).sub(0.08))
  const sky = mix(mix(low, mid, smoothstep(0, 0.32, y)), high, smoothstep(0.25, 0.9, y)).add(vec3(1.5, 0.8, 0.35).mul(glow))
  return mix(vec3(0.06, 0.07, 0.035), sky, trees)
})
/** What a mirror at `p` sees along `d`, blurred by `rough` 0..1. Window, tiles, the dark kitchen behind you. */
export const roomAlong: Call = Fn(([p, d, rough]: any) => {
  const t = p.z.sub(WALL_Z).div(max(d.z.negate(), 1e-3))
  const at = p.add(d.mul(t))
  const open = windowMask(at.xy, t.mul(rough.mul(0.55)).add(0.0015))
  const tile = vec3(0.075, 0.06, 0.044).mul(float(1).add(smoothstep(0.5, 0, at.y)))
  const back = mix(tile, skyColor(d).mul(u.sky).mul(1.15), open)
  const room = mix(vec3(0.028, 0.02, 0.014), vec3(0.075, 0.055, 0.04), smoothstep(0.1, 0.95, d.y))
  return mix(room, back, smoothstep(0.02, 0.1, d.z.negate()))
})
export const fresnel: Call = Fn(([cos, f0]: any) => f0.add(float(1).sub(f0).mul(pow(float(1).sub(cos.clamp(0, 1)), 5))))

// --- waves
/** B-spline lookup: four taps, no facets in the reflections. */
export function soft(tex: THREE.Texture, n = N): Call {
  return Fn(([at]: any) => {
    const st: any = at.mul(n).sub(0.5), i: any = floor(st), f: any = st.sub(i)
    const f2: any = f.mul(f), f3: any = f2.mul(f), g: any = float(1).sub(f)
    const w0 = g.mul(g).mul(g).div(6), w1: any = f3.mul(3).sub(f2.mul(6)).add(4).div(6), w3 = f3.div(6), w2 = float(1).sub(w0).sub(w1).sub(w3)
    const g0 = w0.add(w1), g1 = w2.add(w3)
    const a: any = i.sub(0.5).add(w1.div(g0)).div(n), b: any = i.add(1.5).add(w3.div(g1)).div(n)
    const t = (x: any, y: any) => (texture(tex, vec2(x, y)) as any).level(0)
    return (mix as any)(mix(t(b.x, b.y), t(a.x, b.y), g0.x), mix(t(b.x, a.y), t(a.x, a.y), g0.x), g0.y)
  })
}
const wavesAt = soft(oil.waveTex)
export const waves = (xz: any): any => wavesAt(xz.div(SIZE).add(0.5))
export const stains = (xz: any): any => (texture(oil.stainTex, xz.div(SIZE).add(0.5)) as any).level(0)
export const bowlAt: Call = Fn(([r]: any) => pow(r.div(R).clamp(0, 1.02), CURVE).mul(DEPTH))
export const toPan = (p: any): any => u.panInv.mul(p.sub(u.panPos))

/** Light absorbed per metre of oil: groundnut oil is pale gold, tired oil is tea. */
export const thickness: Call = Fn(([st]: any) =>
  vec3(1.5, 12, 62).add(vec3(38, 82, 130).mul(u.brown.mul(u.brown).mul(1.6).add(u.brown.mul(0.35)))).add(vec3(2, 22, 260).mul(st.x)).add(vec3(14, 210, 300).mul(st.y)))

// --- caustics: a grid dropped through the refracting surface; where it bunches up, light bunches up
const CAUSTIC = 384
const target = new THREE.RenderTarget(CAUSTIC, CAUSTIC, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
const rain = new THREE.Scene()
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
{
  const span = 0.128
  const g = new THREE.PlaneGeometry(span, span, 144, 144).rotateX(-Math.PI / 2)
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false })
  const start = positionLocal.xz
  const w = waves(start)
  // The net on the iron is drawn stronger than the ripples you see: the eye reads it before it reads the surface.
  const n = normalize(vec3(w.x.mul(-3), 1, w.y.mul(-3)))
  const ray = refract(u.sunPan.negate(), n, 1 / 1.47)
  const level = w.z.div(LEVEL_SCALE)
  const deep = level.sub(bowlAt(length(start))).max(0)
  const one = start.add(ray.xz.div(ray.y.negate()).mul(deep))
  const deep2 = level.sub(bowlAt(length(one))).max(0)
  const land = start.add(ray.xz.div(ray.y.negate()).mul(deep2))
  m.vertexNode = vec4(land.x.div(SIZE / 2), land.y.div(SIZE / 2).negate(), 0.5, 1)
  const from = varying(start)
  const area = abs(cross(vec3(dFdx(from), 0), vec3(dFdy(from), 0)).z).div((SIZE / CAUSTIC) ** 2)
  m.colorNode = vec4(vec3(min(area, 7)), 1)
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  rain.add(mesh)
}
export function drawCaustics(renderer: THREE.WebGPURenderer) {
  const before = renderer.getRenderTarget()
  renderer.setRenderTarget(target)
  renderer.render(rain, flat)
  renderer.setRenderTarget(before)
}
/** Multiplies direct sun on anything that lies in the oil. 1 in air. */
export const causticAt: Call = Fn(([world]: any) => {
  const p = toPan(world)
  const c = (texture(target.texture, p.xz.div(SIZE).add(0.5)) as any).level(0).r
  const level = waves(p.xz).z.div(LEVEL_SCALE)
  const under = smoothstep(0, 0.0009, level.sub(p.y)).mul(step(length(p.xz), float(R))).mul(u.hasOil)
  return mix(float(1), pow(c, 1.4).mul(1.5), under)
})
/** For `material.receivedShadowNode` of everything that can lie in the pan. */
export const oilyShadow: Call = Fn(([shadow]: any) => shadow.mul(causticAt(positionWorld)))

/** Things that see less of the room than the rest. three only listens to a material's own number when it also has its own map. */
const dimmed: [THREE.MeshPhysicalNodeMaterial, number][] = []
export const dim = (m: THREE.MeshPhysicalNodeMaterial, k: number) => { dimmed.push([m, k]) }
export const lightDimmed = (map: THREE.Texture) => { for (const [m, k] of dimmed) { m.envMap = map; m.envMapIntensity = k } }

/** Mirror image of the room for flat polished things, added as light. */
export const gloss = (n: any, eye: any, rough: any, f0: any = float(0.04)) => {
  const v = normalize(positionWorld.sub(eye))
  return roomAlong(positionWorld, reflect(v, n), rough).mul(fresnel(dot(n, v).negate(), f0)).mul(float(1).sub(rough.mul(0.6)))
}
/** The ring of flame as a light. Written by hand so that iron can stand in its way. */
export const burnerLight = (n: any) => {
  const p = positionWorld
  const flat: any = vec2(p.x, p.z)
  const near: any = flat.div(max(length(flat), 1e-4)).mul(0.036)
  const d: any = vec3(near.x, 0.031, near.y).sub(p)
  const far: any = vec3(near.x.negate(), 0.031, near.y.negate()).sub(p)
  const from = (v: any) => { const l: any = length(v); return (dot(n, v.div(max(l, 1e-4))) as any).mul(0.75).add(0.25).max(0).div(l.mul(l).add(0.00022)) }
  return vec3(0.07, 0.24, 1).mul(from(d).add(from(far).mul(0.5))).mul(u.flame).mul(0.00024)
}
export { exp }
