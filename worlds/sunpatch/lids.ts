/**
 * The inside of your eyelids. The same light function is asked about your face instead of the floor, spread wide the way
 * skin spreads it, so an edge of shade crosses from one eye to the other exactly when your head does.
 */
import * as THREE from 'three/webgpu'
import { Fn, If, dot, float, fract, max, mix, mx_noise_float, rtt, screenUV, sin, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { clamp, damp, spring } from '@core/feel'
import { GLASS_ROW, W, light, through } from './sun.ts'

export interface Lids {
  /** 0 open .. 1 shut. */
  shut: number
  /** What reaches the closed eyes, 0..1, after the eye has had time to answer. */
  seen: number
  hdr: (color: any) => any
  /** Remember the window as it was when the lids came down. */
  imprint(camera: THREE.PerspectiveCamera, strength: number): void
  update(o: Update): void
}
export interface Update {
  dt: number; t: number; camera: THREE.PerspectiveCamera; head: THREE.Vector3
  /** Sun on the face, 0..1, straight from the world. */
  sun: number; heat: number; dim: number; look: THREE.Vector2
}

export function lids(uTime: any): Lids {
  const u = {
    shut: uniform(0), gain: uniform(0), heat: uniform(0), dim: uniform(1), aspect: uniform(1.6), face: uniform(new THREE.Vector3(0, 0.1, 2)), right: uniform(new THREE.Vector3(1, 0, 0)), up: uniform(new THREE.Vector3(0, 0, -1)),
    drift: uniform(new THREE.Vector2()), after: uniform(0), afterAge: uniform(9), lens: uniform(0.36), from: uniform(new THREE.Matrix4()), at: uniform(new THREE.Vector3()),
  }
  const eyeLag = new THREE.Vector2(), eyeVel = new THREE.Vector2()
  const answer = spring(0, 2.2, 0.22)
  let bleach = 0
  let was = 0

  const inside: any = Fn(([p]: any) => {
    // p: x -aspect..aspect, y -1..1
    const t = uTime
    const q = p.add(u.drift)
    // --- light through skin: broad, slow, and cut by the shapes outside
    const spot = (o: any) => {
      const at = (u.face as any).add((u.right as any).mul(o.x)).add((u.up as any).mul(o.y))
      return through(at, { leaves: 'soft', glass: false })
    }
    const o = vec2(p.x.mul(0.105), p.y.mul(0.085)).add(vec2(mx_noise_float(vec3(p.mul(1.1), t.mul(0.21))), mx_noise_float(vec3(p.mul(1.1), t.mul(0.21).add(9)))).mul(0.022))
    let sun: any = spot(o).mul(0.28)
    const ring = [[0.013, 0.003], [-0.012, 0.005], [0.004, 0.013], [-0.005, -0.013], [0.024, -0.010], [-0.024, 0.011]]
    for (const [x, y] of ring) sun = sun.add(spot(o.add(vec2(x, y))).mul(0.12))
    sun = sun.mul(u.gain)
    // brighter where the light stands, darker toward the bridge of the nose and the brow
    const shape = float(1.12).sub(p.sub(vec2(0.18, 0.32)).length().mul(0.36)).max(0.2)
    const churn = mx_noise_float(vec3(q.mul(1.5).add(vec2(mx_noise_float(vec3(q.mul(1.1), t.mul(0.09))), 0).mul(0.9)), t.mul(0.12)))
    const fine = mx_noise_float(vec3(q.mul(5.2), t.mul(0.3)))
    const lit = sun.mul(shape).mul(churn.mul(0.34).add(0.94)).mul(fine.mul(0.05).add(1))
    const deep = vec3(0.020, 0.0030, 0.0022).mul(churn.mul(0.5).add(1))
    let c: any = deep.add(vec3(1, 0.055, 0.012).mul(lit.mul(0.26))).add(vec3(1.0, 0.145, 0.012).mul(lit.mul(lit).mul(0.46))).add(vec3(1, 0.36, 0.04).mul(lit.pow(4).mul(0.10)))
    c = c.mul((u.heat as any).mul(0.22).add(1))

    // --- floaters: threads in the jelly, always sliding just after the eye
    let float1: any = float(0)
    for (let i = 0; i < 5; i++) {
      const s = i * 2.399
      const home = vec2(Math.cos(s) * 0.75, Math.sin(s * 1.7) * 0.5)
      const r = q.sub(home).sub((u.drift as any).mul(0.8 + i * 0.25)).sub(vec2(sin(t.mul(0.07).add(s)), sin(t.mul(0.05).add(s * 2))).mul(0.12)).add(vec2(0, t.mul(0.008 + i * 0.002)))
      const y = fract(r.y.mul(0.35).add(0.5)).sub(0.5).div(0.35)
      const v = vec2(r.x.mul(Math.cos(s)).sub(y.mul(Math.sin(s))), r.x.mul(Math.sin(s)).add(y.mul(Math.cos(s))))
      const bend = sin(v.x.mul(9 + i * 2).add(s).add(t.mul(0.2))).mul(0.045).add(sin(v.x.mul(4).add(s)).mul(0.05))
      const d = v.y.sub(bend).abs()
      const span = smoothstep(0.20 + (i % 3) * 0.06, 0.08, v.x.abs())
      float1 = float1.add(smoothstep(0.022, 0.006, d).sub(smoothstep(0.040, 0.022, d).mul(0.3)).mul(span))
      const bead = r.sub(vec2(0.1, 0.06 * i)).length()
      float1 = float1.add(smoothstep(0.008, 0.0, bead.sub(0.022).abs()).mul(0.5).mul(i % 2))
    }
    c = c.mul(float(1).sub(float1.mul(0.20)))

    // --- the window, burnt in: first bright, then its own opposite, then nothing
    const ray = (u.from as any).mul(vec4(vec3(p.x.add((u.drift as any).x.mul(1.5)).mul(u.lens), p.y.add((u.drift as any).y.mul(1.5)).mul(u.lens), -1), 0)).xyz
    const k = float(W.sash).sub((u.at as any).z).div(ray.z.min(-0.02))
    const hit = (u.at as any).add(ray.mul(k))
    const soft = mix(float(0.05), float(0.24), smoothstep(0.2, 2.5, u.afterAge))
    const inX = smoothstep(soft.negate(), soft, hit.x.sub(W.x0)).mul(smoothstep(soft.negate(), soft, float(W.x1).sub(hit.x))).mul(smoothstep(0.02, 0.07, hit.x.abs()))
    const inY = smoothstep(soft.negate(), soft, hit.y.sub(W.y0)).mul(smoothstep(soft.negate(), soft, float(W.y1).sub(hit.y)))
    // Glazing bars and the drawn side of the curtain are in it too, until it blurs.
    const bar = smoothstep(0.49, 0.42, fract(hit.y.sub(W.y0 + W.frame).div(GLASS_ROW)).sub(0.5).abs())
    const panes = mix(bar.mul(0.7).add(0.3), float(1), smoothstep(0.2, 1.6, u.afterAge)).mul(mix(float(0.42), float(1), smoothstep(-0.34, -0.2, hit.x))).mul(mx_noise_float(vec3(hit.x.mul(4), hit.y.mul(3), 5)).mul(0.35).add(0.9))
    const ghost = inX.mul(inY).mul(panes).mul((ray.z.lessThan(-0.02) as any).select(1, 0)).mul(u.after)
    const first = smoothstep(0.7, 0.0, u.afterAge), later = smoothstep(0.4, 1.8, u.afterAge)
    c = c.add(vec3(0.20, 0.105, 0.028).mul(ghost).mul(first)).add(vec3(0.003, 0.020, 0.026).mul(ghost).mul(later)).mul(float(1).sub(ghost.mul(later).mul(0.30)))
    return c.mul(u.dim)
  })

  const s = u.shut
  /** How much lid there is at a point of the screen, 0..1, and where the upper one ends. */
  const cover = () => {
    const p = vec2(screenUV.x.mul(2).sub(1).mul(u.aspect), float(1).sub(screenUV.y.mul(2)))
    // Upper lid does nearly all the travelling; both edges are far too close to be sharp.
    const bow = p.x.div(u.aspect).pow(2)
    const upper = mix(float(1.62), float(-0.62), s).sub(bow.mul(mix(0.42, -0.10, s)))
    const lower = mix(float(-1.55), float(-0.60), s).add(bow.mul(mix(0.30, 0.06, s)))
    const blur = mix(float(0.42), float(0.16), s)
    const above = smoothstep(blur.negate(), blur, p.y.sub(upper)), below = smoothstep(blur.negate(), blur, lower.sub(p.y))
    return { p, upper, lid: max(max(above, below), smoothstep(0.93, 1, s)) }
  }
  // Soft all over, so half size will do, and it is only worked out where there is a lid: wide open that is two corners.
  const red = rtt(Fn(() => {
    const { p, lid } = cover(), c = vec3(0).toVar()
    ;(If as any)(lid.greaterThan(0), () => { c.assign(inside(p)) })
    return vec4(c, 1)
  })(), null, null, { resolutionScale: 0.5 } as any)

  const hdr = (color: any) => Fn(() => {
    const { p, upper, lid } = cover()
    // lashes, a soft comb of dark leading the edge down
    const comb = sin(p.x.mul(19).add(sin(p.x.mul(7)).mul(1.4))).mul(0.5).add(0.5).pow(1.5)
    const lash = smoothstep(0.50, 0.0, upper.sub(p.y)).mul(smoothstep(-0.2, 0.12, upper.sub(p.y))).mul(comb.mul(0.6).add(0.25)).mul(smoothstep(0.02, 0.25, s)).mul(smoothstep(1, 0.8, s))
    const open = color.rgb.mul(float(1).sub(lash.mul(0.8))).mul(float(1).sub(s.mul(0.25)))
    return vec4((mix as any)(open, (red as any).sample(screenUV).rgb, lid), 1)
  })()

  const v = new THREE.Vector3()
  const api: Lids = {
    shut: 0, seen: 0, hdr,
    imprint(camera, strength) {
      u.from.value.copy(camera.matrixWorld); u.at.value.copy(camera.position); u.after.value = strength; u.afterAge.value = 0
    },
    update({ dt, t, camera, head, sun, heat, dim, look }) {
      u.shut.value = api.shut
      u.aspect.value = camera.aspect
      u.lens.value = Math.tan((camera.fov * Math.PI) / 360)
      u.face.value.copy(head)
      // Faces are read left to right across the screen, whichever way the body lies.
      v.setFromMatrixColumn(camera.matrixWorld, 0); v.y = 0; u.right.value.copy(v.normalize())
      u.up.value.set(v.z, 0, -v.x)
      // The retina: quick to be dazzled, slower to get used to it.
      answer.target = sun
      answer.hz = sun > answer.value ? 2.6 : 1.1
      answer.step(dt)
      const jump = Math.max(0, sun - was) / Math.max(dt, 1e-3)
      was = sun
      bleach = damp(bleach, clamp(jump * 0.35), bleach < jump * 0.35 ? 9 : 0.9, dt)
      api.seen = Math.max(0, answer.value)
      // `through` already carries the shape of the light, so this is only how the eye feels about it.
      const settle = 1 - 0.30 * clamp(heat) + bleach * 0.75
      u.gain.value = settle * (0.72 + 0.28 * clamp(answer.value / Math.max(0.05, sun)))
      u.heat.value = heat
      u.dim.value = dim
      u.afterAge.value += dt
      u.after.value *= Math.exp(-dt * 0.20)
      // Eyes wander behind the lids and what floats in them arrives late.
      const wx = Math.sin(t * 0.31) * 0.10 + Math.sin(t * 0.83 + 1) * 0.03 + look.x * 0.16, wy = Math.cos(t * 0.27) * 0.06 + look.y * 0.12
      eyeVel.x += ((wx - eyeLag.x) * 14 - eyeVel.x * 4.4) * dt; eyeVel.y += ((wy - eyeLag.y) * 14 - eyeVel.y * 4.4) * dt
      eyeLag.x += eyeVel.x * dt; eyeLag.y += eyeVel.y * dt
      u.drift.value.set(eyeLag.x, eyeLag.y)
    },
  }
  void dot; void light
  return api
}
