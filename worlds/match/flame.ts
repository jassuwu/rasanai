// A flame about as big as a thumbnail, marched per pixel after the temporal upscaler so that its edge never smears.
// Its spine is a chain that the air drags: the tip follows late, overshoots, and stands up again.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import { clamp, damp, drift, smooth, spring3 } from '@core/feel'
import type { Buffers } from '@core/stage'

// The graph types cannot follow a shader this loose, so they are left out of it.
const { atan, dot, exp, float, Fn, If, length, Loop, max, min, mix, mx_noise_float, pow, screenUV, select, sin, smoothstep, sqrt, uniform, vec2, vec3, vec4 } = TSL as any

export interface Flame {
  /** Where the wood is burning, world space. Set every frame. */
  base: THREE.Vector3
  /** Along the stick. */
  stick: THREE.Vector3
  /** 0 out .. 1 a good flame. */
  vigour: number
  /** 0..1, how close to dying: small and blue. */
  blue: number
  /** 0..1, the sulphur burst. */
  flare: number
  /** Brightness this frame including flicker, 0..about 1.2. */
  output: number
  /** Where its light comes from. */
  centre: THREE.Vector3
  height: number
  /** How hard the air is pulling at it, metres per second. */
  wind: THREE.Vector3
  update(dt: number, t: number, camera: THREE.PerspectiveCamera): void
  shade(color: any, g: Buffers): any
  uGlow: any
  ray: { origin: any; dir: any; far: (g: Buffers) => any }
}

const WIDE = 0.36

export function flame(uTime: any): Flame {
  const u = {
    base: uniform(new THREE.Vector3()), stick: uniform(new THREE.Vector3(0, 0, -1)), mid: uniform(new THREE.Vector3()), tip: uniform(new THREE.Vector3()),
    h: uniform(0.03), r: uniform(0.0052), foot: uniform(0.0044), power: uniform(0), blue: uniform(0), flare: uniform(0), centre: uniform(new THREE.Vector3()),
    seed: uniform(0), glow: uniform(0), ember: uniform(0),
    eye: uniform(new THREE.Vector3()), right: uniform(new THREE.Vector3()), up: uniform(new THREE.Vector3()), fwd: uniform(new THREE.Vector3()),
  }
  const dirNode = () => {
    const n = screenUV.mul(2).sub(1)
    return u.fwd.add(u.right.mul(n.x)).sub(u.up.mul(n.y))
  }

  /** What a point in the flame adds to the sight line (rgb), and how brown its unburnt gas is (a). */
  const burning = Fn(([p, d]: any) => {
    const q = p.sub(u.base).toVar()
    const k = q.y.div(u.h).clamp(0, 1.2).toConst()
    // quadratic spine through the dragged middle and tip
    q.subAssign(u.mid.mul(k.mul(k.oneMinus().max(0)).mul(2)).add(u.tip.mul(k.mul(k))))
    // the tongue licks: waves climbing it, stronger near the tip
    const lick = k.mul(k).toConst()
    q.x.subAssign(sin(u.seed.mul(15).sub(k.mul(4.6))).mul(0.0013).add(sin(u.seed.mul(37).sub(k.mul(9))).mul(0.0005)).mul(lick))
    q.z.subAssign(sin(u.seed.mul(12.3).sub(k.mul(4.1)).add(1.7)).mul(0.0013).mul(lick))
    /** 0 at the lowest point of the cup .. 1 at the tip. It is widest at WIDE. */
    const w = q.y.add(u.foot).div(u.h.add(u.foot)).toConst()
    // low down the fire keeps to the wood, less so at the very bottom or the cup would have a flat floor
    const flat = vec2(q.x, q.z).toVar()
    const wood = vec2(u.stick.x, u.stick.z).toConst()
    flat.subAssign(wood.mul(dot(flat, wood).clamp(-0.0045, 0.003)).mul(smoothstep(0.5, 0.1, w)).mul(mix(float(0.28), float(0.8), smoothstep(0.0, 0.22, w))))
    const r = length(flat).toConst()
    const torn = mx_noise_float(vec3(p.x.mul(170), p.y.mul(95).sub(u.seed.mul(5.2)), p.z.mul(170)))
    // above: a tongue with a thin tip. below: an egg on its thin end
    const rise = w.sub(WIDE).div(1 - WIDE).clamp(0, 1).toConst()
    // torn towards the tip, but always closed at the very end
    const j = rise.add(torn.mul(1.5).mul(lick).mul(rise.oneMinus())).clamp(0, 1).toConst()
    const tongue = u.r.mul(pow(j.oneMinus(), 1.2).mul(j.mul(1.2).add(1)).add(0.0001)).toConst()
    // the burst is marched far below the cup: unclamped, its radius turns negative there and the pow below gives NaN
    const l = float(WIDE).sub(w).div(WIDE).clamp(0, 2).toConst()
    const egg = u.r.mul(l.mul(-0.30).add(1)).toConst()
    const above = w.greaterThan(WIDE)
    /** 0 on the axis .. 1 on the surface. */
    const x = select(above, r.div(tongue), pow(pow(r.div(egg), 2.5).add(pow(l, 2.5)), 0.4)).toConst()
    const deep = select(above, r.sub(tongue), x.sub(1).mul(egg)).toConst()
    const within = w.lessThan(1).select(float(1), float(0))
    // the yellow is soot: it starts on the flanks and closes over a hollow where nothing burns yet
    const hollow = exp(x.mul(x).mul(-4.5)).mul(smoothstep(0.66, 0.30, w)).toConst()
    const heat = smoothstep(0.14, 0.40, w).mul(smoothstep(1.10, 0.40, w)).toConst()
    const heart = pow(x.oneMinus().mul(1.45).clamp(0, 1), 1.5).mul(heat).toConst()
    const soot = smoothstep(1.03, 0.62, x).mul(smoothstep(0.16, 0.50, w.add(x.mul(x).mul(0.2)))).mul(hollow.mul(-0.95).add(1)).mul(heat.mul(0.75).add(0.25)).mul(u.blue.oneMinus())
    const yellow = mix(vec3(1.0, 0.215, 0.010), vec3(1.0, 0.58, 0.20), heart).mul(heart.mul(11).add(1.7)).mul(soot)
    // the blue is a skin: edge on it adds up, face on you look through it
    const face = dot(flat, vec2(d.x, d.z)).div(r.add(0.0008))
    const off = deep.add(0.0007).div(0.00042)
    const skin = exp(off.mul(off).negate()).mul(smoothstep(mix(float(0.40), float(0.8), u.blue), 0.08, w)).mul(face.mul(face).mul(-0.85).add(1)).mul(smoothstep(0.0, 0.12, w).mul(0.55).add(0.45))
    const wash = smoothstep(1.0, 0.2, x).mul(smoothstep(0.95, 0.1, w)).mul(u.blue).mul(0.22)
    const cold = vec3(0.05, 0.23, 1.0).mul(skin.mul(u.blue.mul(0.5).add(0.3)).add(wash))
    return vec4(yellow.add(cold), hollow.mul(smoothstep(1.0, 0.6, x)).mul(smoothstep(0.02, 0.16, w)).mul(2.2)).mul(within).mul(u.power)
  })

  const burst = Fn(([p]: any) => {
    const q = p.sub(u.centre).toConst()
    const r = length(q)
    const d = q.div(r.max(0.0001))
    // jets: the head does not burn evenly, it spits
    const spit = mx_noise_float(d.mul(2.6).add(vec3(0, u.seed.mul(-9), u.seed.mul(3)))).mul(0.6).add(mx_noise_float(d.mul(7).add(u.seed.mul(11))).mul(0.35)).add(0.75)
    const size = u.flare.mul(0.013).mul(spit.max(0.15)).add(0.0025)
    const x = r.div(size)
    return mix(vec3(1.0, 0.42, 0.11), vec3(1.0, 0.92, 0.80), exp(x.mul(x).mul(-1.6))).mul(exp(x.mul(x).mul(-1.4))).mul(u.flare.mul(52))
  })

  const far = (g: Buffers) => (g.viewZ as any).negate()

  const shade = Fn(([color, reach]: any) => {
    const d = dirNode().toVar()
    const len = length(d).toConst()
    d.divAssign(len)
    const end = reach.mul(len).toConst()
    const out = color.rgb.toVar()
    If(u.power.add(u.flare).greaterThan(0.001), () => {
      const span = u.h.mul(0.95).max(u.flare.mul(0.05)).add(0.004).toConst()
      const c = u.base.add(vec3(0, u.h.mul(0.45), 0)).add(u.tip.mul(0.35)).sub(u.eye).toConst()
      const b = dot(c, d).toConst()
      const off = dot(c, c).sub(b.mul(b)).toConst()
      const inside = span.mul(span).sub(off).toConst()
      If(inside.greaterThan(0), () => {
        const half = sqrt(inside).toConst()
        // only the stretch of the sight line that passes close to the leaning axis: thirty steps have to find a skin half a millimetre thick
        const o = u.eye.sub(u.base).toConst()
        const axis = vec3(u.tip.x, u.tip.y.add(u.h), u.tip.z).normalize().toConst()
        const slant = dot(d, axis).toConst()
        const open = slant.mul(slant).oneMinus().max(0.02).toConst()
        const near = dot(o, axis).mul(slant).sub(dot(o, d)).div(open).toConst()
        const reachOut = u.r.mul(1.35).add(0.0026).add(length(u.tip).mul(0.3)).max(u.flare.mul(0.05)).div(sqrt(open).max(0.35)).toConst()
        const from = max(max(b.sub(half), near.sub(reachOut)), 0.01).toConst()
        const to = min(min(b.add(half), near.add(reachOut)), end).toConst()
        If(to.greaterThan(from), () => {
          const steps = 30
          const step = to.sub(from).div(steps).toConst()
          const sum = vec4(0).toVar()
          Loop(steps, ({ i }: any) => {
            const p = u.eye.add(d.mul(from.add(step.mul(float(i).add(0.5))))).toConst()
            sum.addAssign(burning(p, d))
            If(u.flare.greaterThan(0.01), () => { sum.addAssign(vec4(burst(p), 0)) })
          })
          sum.mulAssign(step.div(0.011))
          out.assign(out.mul(exp(sum.a.mul(vec3(-0.7, -1.1, -1.6)))).add(sum.rgb))
        })
      })
    })
    // Light caught by the dust in the air between here and the wall, summed exactly along the sight line.
    If(u.glow.greaterThan(0.0001), () => {
      const c = u.centre.sub(u.eye).toConst()
      const b = dot(c, d).toConst()
      const h = sqrt(dot(c, c).sub(b.mul(b)).max(0.00012)).toConst()
      const air = atan(end.sub(b).div(h)).add(atan(b.div(h))).div(h)
      out.addAssign(vec3(1.0, 0.52, 0.2).mul(air).mul(u.glow))
    })
    return vec4(out, 1)
  })

  const mid = spring3(new THREE.Vector3(), 7, 0.45)
  const tip = spring3(new THREE.Vector3(), 4.2, 0.55)
  const last = new THREE.Vector3()
  const vel = new THREE.Vector3()
  const drag = new THREE.Vector3()
  let fresh = true
  let seed = 0
  let grow = 0

  const f: Flame = {
    base: new THREE.Vector3(), stick: new THREE.Vector3(0, 0, -1), vigour: 0, blue: 0, flare: 0, output: 0, centre: new THREE.Vector3(), height: 0.03, wind: new THREE.Vector3(),
    uGlow: u.glow,
    ray: { origin: u.eye, dir: dirNode, far },
    shade: (color, g) => shade(color, far(g)),
    update(dt, t, camera) {
      if (fresh) { last.copy(f.base); fresh = false }
      vel.copy(f.base).sub(last).divideScalar(Math.max(dt, 1e-3))
      last.copy(f.base)
      if (vel.lengthSq() > 25) vel.setLength(5)
      f.wind.lerp(vel, 1 - Math.exp(-dt * 22))
      const speed = f.wind.length()
      seed += dt * (1 + speed * 1.6 + f.blue * 0.8)
      grow = damp(grow, f.vigour, f.vigour > grow ? 5 : 11, dt)
      // hurried through the air it shortens and burns bluer, held still it stretches
      const calm = 1 / (1 + speed * speed * 2.2)
      const breathe = 1 + drift(t * 3.3, 41) * 0.12 + drift(t * 8.1, 42) * 0.07
      // it climbs the wood: with the head hanging it has a whole stick to eat, straight up it has only the end
      const upright = smooth(f.stick.y, 0.8, 0.99)
      const height = (0.0045 + 0.0285 * grow * (1 - f.blue * 0.72)) * (1.2 - 0.3 * f.stick.y - 0.14 * upright) * (0.5 + 0.5 * calm) * breathe
      f.height = damp(f.height, height, 24, dt)
      // the air it is pushed through bends it backwards; the draught in the room leans on it a little
      drag.copy(f.wind).multiplyScalar(-0.021)
      drag.y *= 0.4
      drag.x += drift(t * 0.63, 51) * 0.0024 + drift(t * 3.1, 52) * 0.0022
      drag.z += drift(t * 0.57, 53) * 0.0024 + drift(t * 2.7, 54) * 0.0022
      const most = f.height * 1.25
      if (drag.length() > most) drag.setLength(most)
      tip.target.copy(drag)
      mid.target.copy(drag).multiplyScalar(0.42)
      tip.step(dt)
      mid.step(dt)
      const flick = 1 + drift(t * 5.3, 61) * 0.09 + drift(t * 12.7, 62) * 0.05 - clamp(speed * 0.12, 0, 0.45) * (0.6 + 0.4 * drift(t * 23, 63))
      f.output = grow * flick * (1 - f.blue * 0.93) * (0.55 + 0.45 * calm) + f.flare * f.flare * 2.6
      u.base.value.copy(f.base)
      u.stick.value.copy(f.stick)
      u.mid.value.copy(mid.value)
      u.tip.value.copy(tip.value)
      u.h.value = f.height
      u.foot.value = 0.0044 * (0.4 + 0.6 * grow)
      u.r.value = 0.0054 * (0.35 + 0.65 * grow) * (1 - f.blue * 0.3) * (0.85 + 0.15 * calm)
      u.power.value = Math.min(1, grow * 3) * (0.8 + 0.2 * flick)
      u.blue.value = clamp(f.blue + clamp(speed - 0.7, 0, 2) * 0.2 + upright * 0.16 * grow)
      u.flare.value = f.flare
      u.seed.value = seed
      f.centre.copy(f.base).addScaledVector(tip.value, 0.3)
      f.centre.y += f.height * 0.52
      u.centre.value.copy(f.centre)
      const h = Math.tan((camera.fov * Math.PI) / 360)
      const e = camera.matrixWorld.elements
      u.eye.value.set(e[12], e[13], e[14])
      u.right.value.set(e[0], e[1], e[2]).multiplyScalar(h * camera.aspect)
      u.up.value.set(e[4], e[5], e[6]).multiplyScalar(h)
      u.fwd.value.set(-e[8], -e[9], -e[10])
    },
  }
  void uTime
  return f
}
