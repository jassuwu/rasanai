// What the fox was looking at. Clear black ice a hand thick, with old air in it, and something orange underneath.
import * as THREE from 'three/webgpu'
import { clamp, damp, random } from '@core/feel'
import { POND, pondness } from './land.ts'
import { HOLE } from './trail.ts'
import type { Light } from './light.ts'
import type { Sound } from './sound.ts'
import { Fn, Loop, abs, cos, dot, exp, float, floor, fract, length, max, mix, normalize, pow, reflect, sin, smoothstep, step, uniform, vec2, vec3 } from './tsl.ts'

const ROUND = 6
export type Ice = ReturnType<typeof ice>

export function ice(li: Light) {
  const body = [0, 1].map(() => ({ at: uniform(new THREE.Vector4(HOLE.x + 3, HOLE.z, 0, 0)), how: uniform(new THREE.Vector4(0.6, 0, 1, 0)) }))
  const air = Array.from({ length: ROUND }, () => uniform(new THREE.Vector4(0, 0, 0, 0)))

  const hash = (p: any) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453))
  const hash3 = (p: any) => fract(sin(vec3(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)))).mul(43758.5453))
  const noise = (p: any) => { const i = floor(p), f = fract(p), s = f.mul(f).mul(f.mul(-2).add(3)); return mix(mix(hash(i), hash(i.add(vec2(1, 0))), s.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), s.x), s.y) }

  /** A carp from above. `q` is where the bent ray meets its depth. Returns colour and cover. */
  const carp = (q: any, k: number, sky: any) => {
    const f = body[k], h = f.at.z, L = k ? 0.34 : 0.52
    const rel = q.sub(f.at.xy), fx = sin(h).negate(), fz = cos(h).negate()
    const s = float(0.42).sub(rel.x.mul(fx).add(rel.y.mul(fz)).div(L)).toVar() // 0 nose, 1 end of the tail
    const across = rel.x.mul(fz.negate()).add(rel.y.mul(fx)).div(L)
    const wave = (x: any) => x.mul(x).mul(sin(f.at.w.sub(x.mul(5.2)))).mul(f.how.z).add(x.sub(0.3).mul(x.sub(0.3)).mul(f.how.y))
    const v = across.sub(wave(s.clamp(0, 1.1))).toVar()
    const w = pow(s.clamp(0.0001, 1), 0.52).mul(pow(float(0.9).sub(s).clamp(0, 1), 0.78)).mul(0.245).add(smoothstep(0.7, 0.8, s).mul(0.012)).toVar()
    const t = v.div(w.max(0.004)).toVar()
    const inside = smoothstep(1.04, 0.92, abs(t)).mul(smoothstep(-0.004, 0.012, s)).mul(smoothstep(0.86, 0.83, s))
    const round = float(1).sub(t.mul(t)).max(0).sqrt()
    // markings
    const m = noise(vec2(s.mul(5.2).add(k * 9), v.mul(13).add(4))).mul(0.7).add(noise(vec2(s.mul(13), v.mul(30))).mul(0.3))
    const red = k ? vec3(0.5, 0.52, 0.5) : vec3(1.0, 0.235, 0.02), pale = k ? vec3(0.16, 0.17, 0.16) : vec3(0.98, 0.86, 0.74)
    const skin = mix(pale, red, smoothstep(0.36, 0.44, m.add(k ? 0 : 0.08))).toVar()
    const row = vec2(s.mul(46), v.mul(62)), stag = fract(floor(row.x).mul(0.5)), sc = fract(vec2(row.x, row.y.add(stag))).sub(vec2(0.2, 0.5))
    skin.mulAssign(float(1).sub(smoothstep(0.42, 0.62, length(sc)).mul(0.24).mul(smoothstep(0.16, 0.26, s))))
    skin.mulAssign(mix(0.72, 1, smoothstep(0.05, 0.22, abs(t))).mul(smoothstep(0.7, 0.8, s).oneMinus().mul(0.15).add(0.85)))
    const eyes = smoothstep(0.0125, 0.0085, length(vec2(s.sub(0.095), abs(v).sub(0.049))))
    const lit = skin.mul(sky).mul(round.mul(0.75).add(0.3)).add(sky.mul(pow(round, 9)).mul(0.16)).toVar()
    lit.assign(mix(lit, vec3(0.004), eyes))
    // fins are only stained water
    const fins = float(0).toVar(), ray = float(1).toVar()
    const tail = s.sub(0.8).div(0.27), tw = tail.clamp(0, 1).mul(0.115).add(0.014)
    fins.addAssign(smoothstep(0, 0.05, tail).mul(smoothstep(1, 0.86, tail.add(smoothstep(0.55, 0, abs(v).div(tw)).mul(0.32)))).mul(smoothstep(1, 0.85, abs(v).div(tw))))
    ray.assign(sin(v.div(tw).mul(26)).mul(0.22).add(0.78))
    const flap = sin(f.at.w.mul(0.55)).mul(0.2)
    for (const [at, len, wide, ang] of [[0.24, 0.2, 0.052, 0.62], [0.51, 0.115, 0.034, 0.5]] as const) {
      const av = abs(v), px = s.sub(at), py = av.sub(at < 0.3 ? 0.066 : 0.062), an = flap.mul(at < 0.3 ? 1 : 0.4).add(ang)
      const u = px.mul(cos(an)).add(py.mul(sin(an))), n = px.mul(sin(an)).negate().add(py.mul(cos(an)))
      const e = u.div(len), wd = pow(e.clamp(0, 1), 0.7).mul(wide).max(0.002), side = n.div(wd)
      const fin = smoothstep(0, 0.06, e).mul(smoothstep(1, 0.8, e.add(side.mul(side).mul(0.24)))).mul(smoothstep(1, 0.8, abs(side)))
      ray.assign(mix(ray, sin(side.mul(15)).mul(0.2).add(0.8), step(fins, fin)))
      fins.assign(max(fins, fin))
    }
    const finColor = mix(red, pale, 0.5).mul(sky).mul(0.62).mul(ray)
    const cover = max(inside, fins.mul(0.62)).mul(f.how.w)
    return { color: mix(finColor, lit, inside), cover }
  }

  /** Seen colour of the ice at P. `rough` is how scratched it still is, 0..1. */
  const colour = Fn(([P, V, lit, rough]: any) => {
    const p = P.xz
    const uneven = vec2(noise(p.mul(3.1)).sub(0.5), noise(p.mul(3.1).add(40)).sub(0.5)).mul(0.05).add(vec2(noise(p.mul(21)).sub(0.5), noise(p.mul(21).add(9)).sub(0.5)).mul(0.022))
    const n = normalize(vec3(uneven.x, 1, uneven.y))
    const fres = pow(float(1).sub(dot(n, V).max(0)), 5).mul(0.98).add(0.02)
    const inn = V.xz.negate().add(uneven.mul(0.6)).div(1.31), down = float(1).sub(dot(inn, inn)).max(0.05).sqrt()
    const off = inn.div(down).toVar()
    const sky = li.skyLight(vec3(0, 1, 0)).add(li.u.sunColor.mul(lit).mul(0.1)).toVar()

    const c = vec3(0.006, 0.019, 0.024).mul(sky).mul(2.2).toVar()
    // bottom weed, only just
    const bed = noise(p.add(off.mul(1.2)).mul(4)).mul(noise(p.add(off.mul(1.1)).mul(11).add(5)))
    c.addAssign(vec3(0.02, 0.045, 0.03).mul(sky).mul(bed))
    for (const k of [1, 0]) {
      const f = carp(p.add(off.mul(body[k].how.x)), k, sky.add(vec3(0.16, 0.12, 0.09)).mul(k ? 0.9 : 2.1).mul(exp(vec3(-0.9, -0.5, -0.62).mul(body[k].how.x))))
      c.assign(mix(c, f.color, f.cover))
    }
    // Breath from below, spread flat against the underside.
    for (const b of air) {
      const r = b.z, q = p.add(off.mul(0.2)).sub(b.xy), d = length(q).add(noise(q.mul(40).add(b.xy)).sub(0.5).mul(0.012)).div(r.max(0.001))
      const disc = smoothstep(1, 0.93, d).mul(b.w)
      c.assign(mix(c, sky.mul(vec3(0.5, 0.6, 0.66)).mul(smoothstep(0.62, 0.95, d).mul(0.75).add(0.16)), disc.mul(0.85)))
    }
    // Old gas, frozen in as it rose: flat white coins, one above the other.
    for (const [z, size, seed] of [[0.165, 0.19, 3], [0.125, 0.19, 3], [0.09, 0.19, 3], [0.06, 0.11, 8], [0.03, 0.075, 15]] as const) {
      const q = p.add(off.mul(z)).div(size), i = floor(q), h = hash3(i.add(seed)), g = hash(i.add(z * 900))
      const r = h.z.mul(0.2).add(0.07).mul(g.mul(0.6).add(0.55)), d = length(fract(q).sub(h.xy.mul(0.44).add(0.28)).mul(vec2(1, h.x.mul(0.2).add(0.9)))).div(r)
      const there = float(1).sub(smoothstep(0.3, 0.34, hash(i.add(seed * 7))))
      const coin = smoothstep(1, 0.88, d).mul(smoothstep(0.5, 1, d).mul(0.5).add(0.32)).mul(there)
      c.assign(mix(c, sky.mul(vec3(0.72, 0.82, 0.88)).mul(1 - z * 1.8), coin.mul(0.8)))
    }
    // Cracks are sheets, not lines: followed down through the ice they lean.
    const grain = li.grainAt()
    Loop(9, ({ i }: any) => {
      const z = float(i).add(grain).mul(0.021).add(0.001), q = p.add(off.mul(z)).toVar()
      const warp = vec2(noise(q.mul(1.3)), noise(q.mul(1.3).add(17))).mul(1.5)
      const a = abs(noise(q.mul(1.15).add(warp).add(vec2(z.mul(1.6), 0))).sub(0.5)), b = abs(noise(q.mul(2.3).add(warp.mul(1.7)).add(vec2(31, z.mul(-2.2)))).sub(0.47))
      const some = smoothstep(0.45, 0.62, noise(q.mul(0.9).add(70)))
      const crack = smoothstep(0.0042, 0.0006, a).add(smoothstep(0.004, 0.0008, b).mul(some).mul(0.6)).mul(noise(vec2(q.x.mul(60).add(q.y.mul(47)), z.mul(160))).mul(0.8).add(0.25))
      c.assign(mix(c, sky.mul(vec3(0.7, 0.86, 0.92)), crack.mul(0.2).mul(z.mul(-3.4).add(1)).clamp(0, 1)))
    })
    // what brushing leaves behind
    const swipe = noise(vec2(p.x.mul(34).add(p.y.mul(11)), p.y.mul(150).sub(p.x.mul(38)))).mul(noise(p.mul(9))), film = smoothstep(0.42, 0.85, swipe.add(rough.mul(0.55))).mul(0.3).add(0.012)
    c.assign(mix(c, sky.mul(0.8).add(li.u.sunColor.mul(lit).mul(0.25)), film))
    // the sky lying in it, with the tops of the firs
    const R = reflect(V.negate(), n), ridge = noise(vec2(R.x.div(R.z.abs().add(0.2)).mul(9), 3)).mul(0.09).add(0.12)
    c.assign(mix(c, li.skyNode(R).mul(mix(0.12, 1, smoothstep(ridge.sub(0.03), ridge.add(0.02), R.y))), fres.mul(film.oneMinus())))
    return c
  })

  return { colour, body, air }
}

/** It is not tame. It is curious, which looks the same if you hold still. */
export function fish(ic: Ice, so: Sound, o: { released(x: number, z: number): void }) {
  const rnd = random('carp')
  const swim = [0, 1].map((k) => ({
    x: HOLE.x + 2 - k * 3, z: HOLE.z + 1.5, vx: 0, vz: 0, h: 0, turn: 0, phase: k * 2, depth: 0.6 + k * 0.35, amp: 0.05, tx: HOLE.x, tz: HOLE.z, next: 0, scared: 0,
  }))
  const bubbles = Array.from({ length: ROUND }, () => ({ x: 0, z: 0, r: 0, want: 0, a: 0 }))
  let still = 0, near = 0, slot = 0, song = 9
  return {
    swim,
    get here() { return near },
    scare(x: number, z: number, force: number) { for (const s of swim) { const d = Math.hypot(s.x - x, s.z - z); if (d < 2.6 * force) { s.scared = 1.6; const k = 3.4 / Math.max(0.2, d); s.tx = s.x + (s.x - x) * k; s.tz = s.z + (s.z - z) * k; s.next = 2.2 } } },
    /** me: where you stand. palm: where your glove lies on the ice, if it does. */
    update(dt: number, t: number, me: { x: number; z: number; still: boolean; low: boolean }, palm: { x: number; z: number } | null) {
      const away = Math.hypot(me.x - HOLE.x, me.z - HOLE.z), at = palm ?? (pondness(me.x, me.z) < 1 && me.low ? me : null)
      still = me.still ? still + dt : 0
      for (const [k, s] of swim.entries()) {
        s.scared = Math.max(0, s.scared - dt)
        s.next -= dt
        let calm = 0.2, depth = 0.4 + k * 0.4, face: number | null = null
        if (s.scared > 0) calm = 1.7
        else if (k === 0 && palm) { // its nose under the middle of your hand
          // It comes in from the far side, where you can see all of it.
          const px = palm.x - me.x, pz = palm.z - me.z, l = Math.hypot(px, pz) || 1, ux = (px * 0.75 + pz * 0.66) / l, uz = (pz * 0.75 - px * 0.66) / l
          s.tx = palm.x + ux * 0.29; s.tz = palm.z + uz * 0.29; calm = 0.75; depth = 0.25; face = Math.atan2(ux, uz)
          if (Math.hypot(s.tx - s.x, s.tz - s.z) < 0.12) near += dt; else near = Math.max(0, near - dt)
        } else if (k === 0 && at === null && away < 2.4 && still > 1.1) { s.tx = HOLE.x + Math.sin(t * 0.21) * 0.1; s.tz = HOLE.z + Math.cos(t * 0.17) * 0.07; calm = 0.42; depth = 0.31; face = Math.atan2(-(me.x - s.x), -(me.z - s.z)) + 0.9 } else if (k === 0 && at && still > 0.7) { s.tx = (at.x + HOLE.x * 2) / 3; s.tz = (at.z + HOLE.z * 2) / 3; calm = 0.45; depth = 0.28 } else if (s.next < 0) {
          // Otherwise it goes about its slow business, passing under the window now and then.
          const a = rnd() * 6.283, r = rnd() < 0.45 ? 0.15 : 0.9 + rnd() * 2
          s.tx = HOLE.x + Math.cos(a) * r; s.tz = HOLE.z + Math.sin(a) * r; s.next = 4 + rnd() * 5
        }
        const u = (s.tx - POND.x) / (POND.rx * 0.8), v = (s.tz - POND.z) / (POND.rz * 0.8), q = Math.hypot(u, v)
        if (q > 1) { s.tx = POND.x + (s.tx - POND.x) / q; s.tz = POND.z + (s.tz - POND.z) / q }
        const dx = s.tx - s.x, dz = s.tz - s.z, d = Math.hypot(dx, dz), want = Math.min(calm, d * 1.5), kx = d > 1e-3 ? dx / d : 0, kz = d > 1e-3 ? dz / d : 0
        // It can only push along its own length.
        const go = d > 0.1 ? Math.atan2(-dx, -dz) : face ?? s.h
        const err = Math.atan2(Math.sin(go - s.h), Math.cos(go - s.h)), rate = clamp(err * 2.6, -1, 1) * (0.7 + 2.6 * Math.min(1, calm))
        s.turn = damp(s.turn, rate, 6, dt); s.h += s.turn * dt
        const push = want * Math.max(0.12, Math.cos(err)), fx = -Math.sin(s.h), fz = -Math.cos(s.h)
        s.vx = damp(s.vx, fx * push * 0.85 + kx * want * 0.15, s.scared > 0 ? 7 : 2.2, dt); s.vz = damp(s.vz, fz * push * 0.85 + kz * want * 0.15, s.scared > 0 ? 7 : 2.2, dt)
        s.x += s.vx * dt; s.z += s.vz * dt
        const sp = Math.hypot(s.vx, s.vz)
        s.phase += dt * (2.1 + sp * 17 + Math.abs(s.turn) * 1.6)
        s.amp = damp(s.amp, 0.035 + Math.min(0.12, sp * 0.16), 5, dt)
        s.depth = damp(s.depth, depth, 1.6, dt)
        const b = ic.body[k]
        b.at.value.set(s.x, s.z, s.h, s.phase % 6283.185); b.how.value.set(s.depth, clamp(-s.turn * 0.24, -0.4, 0.4), s.amp, 1)
      }
      if (near > 1.5) {
        // It breathes out, and the breath stays under the ice where your hand was.
        near = -5
        const s = swim[0], b = bubbles[slot = (slot + 1) % ROUND]
        b.x = s.x - Math.sin(s.h) * 0.17; b.z = s.z - Math.cos(s.h) * 0.17; b.r = 0.004; b.want = 0.018 + rnd() * 0.016; b.a = 1
        so.tock(0.5)
        o.released(b.x, b.z)
      }
      for (const [i, b] of bubbles.entries()) { b.r = damp(b.r, b.want, 3.5, dt); ic.air[i].value.set(b.x, b.z, b.r * (1 + 0.05 * Math.sin(t * 2 + i)), b.a) }
      // The sheet sings now and then, more when somebody is standing on it.
      song -= dt * (pondness(me.x, me.z) < 1.1 ? 2.2 : 1)
      if (song < 0) { song = 22 + rnd() * 26; const a = rnd() * 6.283; so.ice({ x: POND.x + Math.cos(a) * 14, y: POND.level, z: POND.z + Math.sin(a) * 10 }, 0.55) }
    },
  }
}
