import * as THREE from 'three/webgpu'
import {
  attribute, cameraViewMatrix, clamp, cos, dot, exp, float, floor, Fn, fract, If, length, Loop, max, mix, mx_fractal_noise_float,
  normalize, positionWorld, sin, smoothstep, sqrt, uniform, vec2, vec3, vec4,
} from 'three/tsl'
import { bodyColor, creep, tea, through } from './tea.ts'

const hash2: any = /*@__PURE__*/ Fn(([p]: any) => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453))).setLayout({ name: 'chaiHash2', type: 'vec2', inputs: [{ name: 'p', type: 'vec2' }] })

/**
 * One size of bubble. Bubbles share walls the way soap does (a power diagram), are born small, swell, and pop.
 * Gives the direction from the middle (xy, -1..1), how near the wall is (z), and a number of its own (w, 0 where there is none).
 */
const bubbles: any = /*@__PURE__*/ Fn(([p, life, fill]: any) => {
  const cell = floor(p).toVar()
  const f = fract(p).toVar()
  const best = float(1e3).toVar()
  const second = float(1e3).toVar()
  const out = vec4(0).toVar()
  ;(Loop as any)(9, (({ i }: any) => {
    const o: any = (vec2 as any)(float(i.mod(3)).sub(1), float(i.div(3)).sub(1))
    const h: any = hash2(cell.add(o)).toVar()
    const g = fract(h.x.mul(17.31).add(life.mul(h.y.add(0.5)))).toVar()
    const alive = smoothstep(0.0, 0.2, g).mul(smoothstep(1.0, 0.94, g)).mul(smoothstep(h.x.sub(0.08), h.x.add(0.08), fill))
    const r = mix(0.3, 0.72, h.y.mul(h.y)).mul(alive.mul(g.mul(0.3).add(0.7))).toVar()
    const c = f.sub(o.add(0.5).add(h.sub(0.5).mul(0.72))).toVar()
    const d = (dot as any)(c, c).sub(r.mul(r)).toVar()
    If(d.lessThan(best), () => {
      second.assign(best)
      best.assign(d)
      out.assign((vec4 as any)(c.div(max(r as any, 0.02)), r, h.x.add(0.01)))
    }).ElseIf(d.lessThan(second), () => { second.assign(d) })
  }) as any)
  const wall = clamp(second.sub(best).mul(3.2), 0, 1)
  return vec4(out.xy, wall, out.w.mul(smoothstep(0.02, -0.02, best)))
}).setLayout({ name: 'chaiBubbles', type: 'vec4', inputs: [{ name: 'p', type: 'vec2' }, { name: 'life', type: 'float' }, { name: 'fill', type: 'float' }] })

export interface Head {
  /** 0 bare tea .. 1 a deep head. */
  foam: { value: number }
  /** How much air the tea itself carries: its colour. */
  air: { value: number }
  /** Runs on; bubbles are born and die by it. */
  life: { value: number }
  /** 0 fine and fresh .. 1 old, few and large. */
  coarse: { value: number }
  /** Where the rope lands, in metres from the middle, and how hard. */
  hit: { value: THREE.Vector3 }
  spin: { value: number }
  radius: { value: number }
}
export const headOf = (): Head => ({
  foam: { value: 0 }, air: { value: 0 }, life: { value: 0 }, coarse: { value: 0 }, hit: { value: new THREE.Vector3() }, spin: { value: 0 }, radius: { value: 0.04 },
})

/** One material serves every cup: each mesh carries its own numbers in `userData`, read as it is drawn. */
export const own = (path: string, start: any = 0) => {
  const [a, b] = path.split('.')
  return (uniform(start) as any).onObjectUpdate(({ object }: any, self: any) => { const v = b ? object.userData[a]?.[b]?.value : object.userData[a]?.value; return v ?? self.value })
}
const mine = { foam: own('head.foam'), air: own('head.air'), life: own('head.life'), coarse: own('head.coarse'), hit: own('head.hit', new THREE.Vector3()), spin: own('head.spin'), radius: own('head.radius', 0.04) }

/** Colour, normal and shine of a tea surface seen from above. `p` is metres from the middle, `edge` 0 at the wall. */
export const surfaceOf = (p0: any, edge: any) => {
  const u = mine as any
  const c = cos(u.spin), s = sin(u.spin)
  const p = vec2(p0.x.mul(c).sub(p0.y.mul(s)), p0.x.mul(s).add(p0.y.mul(c))).toVar()
  const off = p0.sub(u.hit.xy)
  const near = length(off)
  const churn = exp(near.mul(-95)).mul(u.hit.z)
  const wobble = vec2(mx_fractal_noise_float(vec3(p.mul(170), u.life.mul(0.6)), 2), mx_fractal_noise_float(vec3(p.mul(170).add(9), u.life.mul(0.6)), 2)).mul(0.0011)
  const q = p.add(wobble).toVar()
  const fine = bubbles(q.div(mix(0.00085, 0.0016, u.coarse)), u.life.mul(0.35), float(1.2)).toVar()
  const mid = bubbles(q.div(mix(0.0021, 0.0036, u.coarse)).add(31.7), u.life.mul(0.22), clamp(u.foam.mul(0.75).add(0.12), 0, 1).mul(mix(0.62, 0.9, u.coarse))).toVar()
  const big = bubbles(q.div(mix(0.0052, 0.0074, u.coarse)).add(77.1), u.life.mul(0.16), clamp(u.foam.mul(0.32).add(churn.mul(0.5)).add(u.coarse.mul(0.2)), 0, 0.72)).toVar()

  // thin foam hides at the wall and in rafts; a real head covers everything
  const raft = mx_fractal_noise_float(vec3(q.mul(74), u.life.mul(0.05)), 3).mul(0.5).add(0.5)
  const wall = exp(edge.mul(-7))
  const cover = smoothstep(0.5, 0.62, raft.mul(0.75).add(wall.mul(0.55)).add(u.foam.mul(1.15)).sub(0.22)).toVar()

  const body = bodyColor(u.air).mul(mx_fractal_noise_float(vec3(q.mul(vec2(40, 95)), u.life.mul(0.2)), 3).mul(0.16).add(1))
  const cream = mix(tea.foam, body, float(0.42).sub(u.air.mul(0.2)))
  const isMid = smoothstep(0.0, 0.05, mid.w)
  const isBig = smoothstep(0.0, 0.05, big.w)
  const dome = (b: any) => sqrt(max(float(1).sub(dot(b.xy, b.xy)), 0.02))
  const pores = cream.mul(mix(0.6, 1.06, fine.z)).mul(mix(0.88, 1.05, fine.w))
  // a bubble is a window: tea shows through its middle, light piles up at its wall
  const pane = (b: any, clear: any) => mix(mix(cream, body.mul(0.72), clear).mul(mix(0.7, 1, b.w)), cream.mul(1.22), smoothstep(0.55, 0.02, b.z).mul(0.8).add(smoothstep(0.72, 0.98, length(b.xy)).mul(0.35)))
  const froth = mix(mix(pores, pane(mid, 0.5), isMid), pane(big, 0.82), isBig)
  const color = mix(body, froth, cover)

  const tilt = mix(mix(fine.xy.mul(0.42), mid.xy.mul(0.62), isMid), big.xy.mul(0.7), isBig)
  const ring = sin(near.mul(900).sub(u.life.mul(70))).mul(exp(near.mul(-70))).mul(u.hit.z).mul(0.35)
  const dir = off.div(max(near, 1e-4))
  const slope: any = (tilt as any).mul(cover).add(dir.mul(ring.mul(cover.oneMinus().mul(0.8).add(0.2))))
  const back = vec2(slope.x.mul(c).add(slope.y.mul(s)), slope.y.mul(c).sub(slope.x.mul(s)))
  const rise = smoothstep(0.09, 0, edge).mul(0.5)
  const outward = p0.div(max(length(p0), 1e-4))
  const n = normalize(vec3(back.x.sub(outward.x.mul(rise)), dome(big).mul(isBig).mul(0.2).add(0.9), back.y.sub(outward.y.mul(rise))))
  const rough = mix(float(0.06), mix(float(0.42), float(0.1), max(isMid.mul(0.7), isBig)), cover)
  return { color, normal: n, rough, cover, body }
}

/** Level tea in anything. Vertices are in world space; `spot` is metres from the middle and nearness to the wall. */
let shared: THREE.MeshPhysicalNodeMaterial | null = null
export function surfaceMaterial() {
  if (shared) return shared
  const m = new THREE.MeshPhysicalNodeMaterial({ ior: 1.35 })
  const spot = attribute('spot', 'vec3') as any
  const s = surfaceOf(spot.xy, spot.z)
  m.colorNode = s.color
  m.roughnessNode = s.rough
  m.normalNode = normalize((cameraViewMatrix as any).mul(vec4(s.normal, 0)).xyz)
  m.emissiveNode = creep(s.color, s.normal, positionWorld).mul(1.4).add(through(float(0.006), s.normal.negate(), positionWorld).mul(s.cover).mul(0.12))
  return (shared = m)
}
export const airOf = mine.air
