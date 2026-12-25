// The rotor, drawn without ever drawing a blade twice. For each pixel the shader works out which stretch of rotor angle
// put plastic in front of it, then measures how much of the eye's exposure that stretch covers. Still, slow and fast are the same
// formula, so there is no swap between "real" blades and a blurred disc.
//
// A strobe rides on top. Street lamps on 50 Hz mains pulse 100 times a second, and a humming head shakes its own eyes at the pitch
// of the note: both freeze faint blades inside the blur. See flower.ts.
import * as THREE from 'three/webgpu'
import {
  Fn, If, Loop, abs, atan, cameraPosition, clamp, cross, dot, exp, float, floor, fwidth, length, max, min, mix, modelWorldMatrixInverse, normalize,
  mx_noise_float, positionGeometry, positionWorld, pow, select, sign, smoothstep, sqrt, step, uniform, vec2, vec3, vec4,
} from 'three/tsl'
import { MOST } from './flower.ts'
import { BLADES } from './rotor.ts'

export const RADIUS = 0.186
/** Metres of depth gained per radian along the blade. */
const PITCH = 0.043
const PERIOD = (Math.PI * 2) / BLADES
const STROBES = MOST

/** `sun` says how much of the lamp gets through the window to a world position. */
export function blades(sun: (p: any) => any) {
  const u: Record<string, any> = {
    /** Rotor angle now, radians, wrapped. Clockwise seen from the front. */
    angle: uniform(0),
    /** Radians swept during the exposure. */
    sweep: uniform(0),
    /** Radians between two strobe pulses, since the last pulse, and where the first instant is. */
    step: uniform(0), since: uniform(0), first: uniform(0),
    strobe: uniform(0),
    /** 0: older instants fade. Otherwise this many of them count, all alike, what you see stands still, and it is made of light. */
    even: uniform(0), petal: uniform(0),
    /** Lamp in the head's own space, and its colour times brightness at the fan. */
    key: uniform(new THREE.Vector3(1, 0.4, -0.6)), keyColor: uniform(new THREE.Color(1, 0.55, 0.2)),
    front: uniform(new THREE.Color(0.02, 0.02, 0.03)), back: uniform(new THREE.Color(0.02, 0.02, 0.03)),
    plastic: uniform(new THREE.Color('#2b8fae')),
  }

  /** Leading and trailing edge of one blade at this radius, radians from its middle line. */
  const outline = (r: any) => {
    const t = clamp(r.sub(0.03).div(RADIUS - 0.03), 0, 1)
    const sweepBack = t.mul(t).mul(-0.42).add(t.mul(0.16))
    const root = smoothstep(-0.02, 0.32, t)
    // Rounded corners: the leading tip much more than the trailing one.
    const tip = t.sub(0.72).div(0.28).max(0)
    const tail = t.sub(0.86).div(0.14).max(0)
    const wide = mix(0.36, 0.66, root)
    const a = sweepBack.sub(wide).add(float(1).sub(sqrt(max(float(1).sub(tip.mul(tip)), 0))).mul(0.62))
    const b = sweepBack.add(wide).sub(float(1).sub(sqrt(max(float(1).sub(tail.mul(tail)), 0))).mul(0.3))
    return vec2(a, max(b, a))
  }
  const overlap = (a0: any, a1: any, b0: any, b1: any) => max(min(a1, b1).sub(max(a0, b0)), 0)

  /** xyz: light coming off the plastic. w: coverage. Second output: how much the covered part dims what is behind. */
  const shade = Fn(() => {
    const cam = (modelWorldMatrixInverse as any).mul(vec4(cameraPosition, 1)).xyz
    const p0: any = positionGeometry
    const ray = p0.sub(cam)
    const slope = ray.xy.div(ray.z.abs().max(0.12).mul(sign(ray.z)))
    const view = normalize(ray).negate()
    const r0 = length(p0.xy).max(0.02)
    const theta = atan(p0.y, p0.x)
    // How fast the angle and the radius under this pixel change with depth.
    const turn = p0.x.mul(slope.y).sub(p0.y.mul(slope.x)).div(r0.mul(r0)).mul(PITCH)
    const out = dot(p0.xy, slope).div(r0).mul(PITCH)
    const squash = float(1).sub(turn)
    const s = squash.abs().max(0.08).mul(sign(squash))
    const guess = outline(r0)
    const lead = outline(r0.add(out.mul(guess.x))).x
    const trail = outline(r0.add(out.mul(guess.y))).y
    const inside = smoothstep(RADIUS, RADIUS - 0.0015, r0).mul(smoothstep(0.026, 0.028, r0))

    // In rotor-angle terms the blade under this pixel is on from `on` to `off`.
    const e0 = theta.sub(s.mul(lead)), e1 = theta.sub(s.mul(trail))
    const on = min(e0, e1), off = max(e0, e1)
    // At least a pixel wide, which is all the antialiasing it needs.
    const pixel = length(vec2(fwidth(p0.x), fwidth(p0.y))).div(r0)
    const open = max(u.sweep, pixel.mul(1.2))
    // The blades turn clockwise, so where they have been is at larger angles.
    const w0 = u.angle, w1 = w0.add(open)
    const rim = float(0.0023).div(r0).mul(s.abs().add(0.25))

    const seen = float(0).toVar(), edge = float(0).toVar(), light = vec3(0).toVar()

    const plastic = vec3(u.plastic)
    const window = sun(positionWorld).toVar()
    const surface = (psi: any) => {
      // Moulded with a scoop: the pitch opens toward the trailing edge.
      const twist = float(PITCH).mul(psi.mul(0.5).add(1)).div(r0)
      const at = theta.add(turn.mul(psi))
      const round = vec3(at.sin().negate(), at.cos(), 0), outward = vec3(at.cos(), at.sin(), 0)
      const n = normalize(vec3(0, 0, 1).sub(round.mul(twist)).sub(outward.mul(psi.mul(0.18).add(0.06))))
      const l = normalize(u.key) as any
      const nl = dot(n, l)
      const facing = sign(dot(n, view))
      // The motor stands between the lamp and the middle of the disc.
      const shade2: any = p0.xy.add(l.xy.mul(float(0.1).div(max((l as any).z.negate(), 0.15))))
      const clear = mix(0.35, 1, smoothstep(0.045, 0.085, length(shade2)))
      const lit = max(nl.mul(facing), 0), through = max(nl.mul(facing).negate(), 0)
      const half = normalize(l.add(view))
      const gloss = pow(max(abs(dot(n, half)), 0), 60).mul(1.1).add(pow(max(abs(dot(n, half)), 0), 9).mul(0.1))
      const glancing = pow(float(1).sub(abs(dot(n, view))), 4)
      const key = vec3(u.keyColor).mul(clear).mul(window)
      const deep = pow(plastic, vec3(0.8))
      return key.mul(plastic.mul(lit.mul(0.2)).add(deep.mul(through.mul(0.34)))).add(key.mul(gloss.mul(0.75)))
        .add(vec3(u.front).mul(plastic.mul(0.7).add(glancing.mul(0.8)))).add(vec3(u.back).mul(deep.mul(0.6)))
    }

    // Long exposure. At top speed two thirds of a turn goes by, so up to four blades take part.
    const first = floor(w0.sub(off).div(PERIOD)).add(1)
    Loop({ start: 0, end: 4, type: 'int' }, ({ i }: any) => {
      const c = first.add(float(i)).mul(PERIOD)
      const a = on.add(c), b = off.add(c)
      const got = overlap(w0, w1, a, b).toVar()
      If(got.greaterThan(0), () => {
        const mid = max(w0, a).add(min(w1, b)).mul(0.5).sub(c)
        seen.addAssign(got)
        edge.addAssign(overlap(w0, w1, a, a.add(rim)).add(overlap(w0, w1, b.sub(rim), b)))
        light.addAssign(surface(theta.sub(mid).div(s)).mul(got))
      })
    })
    light.divAssign(max(seen, 1e-5))
    seen.divAssign(open)
    edge.divAssign(open)

    // The strobe: a handful of instants instead of one long look.
    const shine = float(0).toVar()
    If(u.strobe.greaterThan(0.004), () => {
      const s1 = float(0).toVar(), s2 = float(0).toVar(), s3 = vec3(0).toVar(), sum = float(0).toVar()
      Loop({ start: 0, end: STROBES, type: 'int' }, ({ i }: any) => {
        const k = float(i)
        const weight = select(u.even.greaterThan(0.5), u.even.sub(k).clamp(0, 1), float(1).sub(k.add(u.since.div(max(u.step.abs(), 1e-4))).div(6)).max(0)).toVar()
        const phi = u.first.add(k.mul(u.step))
        const c = floor(phi.sub(on).div(PERIOD)).mul(PERIOD)
        const local = phi.sub(c).toVar()
        const soft = pixel.mul(0.8).add(0.012)
        const hit = smoothstep(on.sub(soft), on.add(soft), local).mul(smoothstep(off.add(soft), off.sub(soft), local)).toVar()
        const side = min(local.sub(on), off.sub(local)).toVar()
        s1.addAssign(hit.mul(weight))
        s2.addAssign(smoothstep(rim.mul(2.2).add(soft), rim.mul(0.4), side.abs()).mul(weight))
        sum.addAssign(weight)
        If(hit.greaterThan(0.01), () => {
          s3.addAssign(surface(theta.sub(local).div(s)).mul(hit).mul(weight))
          // Light caught in the plastic, by metres from the cut edges: a bright lip all round, and a slow fall away from the leading one,
          // so that each petal starts bright over the dim end of the next.
          const front = off.sub(local).max(0).mul(r0).toVar(), tail = local.sub(on).max(0).mul(r0), out2 = float(RADIUS).sub(r0).mul(1.3)
          const lip: any = min(min(front, tail.mul(1.8)), out2)
          const grain = front.mul(1500).add(r0.mul(60)).sin().mul(0.5).add(0.5)
          shine.addAssign(exp(lip.mul(-1 / 0.0032)).mul(0.62).add(exp(min(front, out2.mul(1.6)).mul(-1 / 0.017)).mul(grain.mul(0.14).add(0.86)).mul(0.62)).add(0.035).mul(hit).mul(weight))
        })
      })
      const total = s1.max(1e-4)
      light.assign(mix(light, s3.div(total), u.strobe.mul(0.9)))
      seen.assign(mix(seen, s1.div(sum.max(1e-4)), u.strobe))
      edge.assign(mix(edge, s2.div(sum.max(1e-4)).mul(mix(float(2.1), float(0.5), u.petal)), u.strobe))
    })

    const cover = seen.mul(inside).clamp(0, 1)
    // Cut edges of tinted plastic gather light and glow.
    const glow = pow(plastic, vec3(0.6)).mul(vec3(u.keyColor).mul(0.55).add(vec3(u.front).mul(2.2)).add(vec3(u.back).mul(1.5)))
    // Your petals are lit from the lamp's side with the lamp, and from the other with the cold window over the road.
    const toLamp = (p0.xy.div(r0) as any).dot(normalize(vec2(u.key.x, u.key.y))).mul(0.5).add(0.5)
    const cold = vec3(0.13, 0.6, 0.8).mul(dot(vec3(glow), vec3(0.3, 0.6, 0.1)))
    const flame = vec3(u.keyColor).mul(vec3(0.46, 0.33, 0.16))
    const tone = mix(mix(cold, glow, smoothstep(-0.05, 0.36, toLamp)), flame, smoothstep(0.66, 1.02, toLamp).mul(0.72))
    const toHub = smoothstep(0.025, 0.165, r0).mul(0.93).add(0.07)
    const petals = tone.mul(shine).mul(toHub).mul(window.mul(0.4).add(0.8)).mul(u.petal).mul(inside)
    const dust = mx_noise_float(vec3(p0.xy.mul(90), 1)).mul(0.06)
    const rgb: any = light.mul(cover).mul(u.petal.min(1).mul(-0.62).add(1)).mul(dust.add(1)).add(glow.mul(edge).mul(inside)).add(petals)
    const veil: any = cover.add(edge.mul(inside).mul(0.4)).add(shine.mul(toHub).mul(u.petal).mul(inside).mul(0.3)).min(1)
    return vec4(rgb, veil)
  })

  const g = new THREE.RingGeometry(0.02, RADIUS, 96, 12)
  const dim = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  dim.blending = THREE.CustomBlending
  dim.blendSrc = THREE.ZeroFactor
  dim.blendDst = THREE.SrcColorFactor
  dim.blendSrcAlpha = THREE.ZeroFactor
  dim.blendDstAlpha = THREE.OneFactor
  const tint = pow(vec3(u.plastic), vec3(0.55)).mul(0.92)
  const add = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  add.blending = THREE.CustomBlending
  add.blendSrc = THREE.OneFactor
  add.blendDst = THREE.OneFactor
  add.blendSrcAlpha = THREE.ZeroFactor
  add.blendDstAlpha = THREE.OneFactor
  const s: any = shade()
  // While you sing the plastic is seen against the dark, the way a lit window is.
  dim.outputNode = vec4(mix(vec3(1), tint.mul(mix(vec3(1), vec3(0.34, 0.42, 0.44), u.petal.min(1))), s.w), 1)
  add.outputNode = vec4(s.xyz, 1)
  const root = new THREE.Group()
  const a = new THREE.Mesh(g, dim), b = new THREE.Mesh(g, add)
  a.renderOrder = 1; b.renderOrder = 2
  root.add(a, b)

  return {
    root, u,
    /**
     * turn and speed in revolutions. `exposure` is how long the eye gathers light, `f` what freezes them.
     */
    set(turn: number, speed: number, exposure: number, f: { step: number; since: number; amount: number; mine: number; even: number; open: number }, swell = 1) {
      const TAU = Math.PI * 2
      const wrap = (x: number) => x - Math.floor(x)
      u.angle.value = -wrap(turn / 1) * TAU
      u.sweep.value = Math.abs(speed) * exposure * TAU
      u.step.value = f.step * TAU
      u.since.value = f.since * TAU
      u.first.value = f.even ? -f.since * TAU : u.angle.value + u.since.value
      u.strobe.value = f.amount
      u.even.value = f.even * f.open
      // More petals lie over each other more often. Together they should not be brighter than a few.
      u.petal.value = (swell * f.mine * f.even) / (0.72 + 0.1 * f.open)
    },
  }
}
