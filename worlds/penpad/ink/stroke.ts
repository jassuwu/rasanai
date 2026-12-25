// From where the point has been to what the pen left there. The same code draws your line as you make it, a
// stranger's line as it arrives, and last week's page all at once: it only ever sees points and their times.
import { clamp } from '@core/feel'
import type { Field } from './field'
import type { PenSpec } from './pens'
import { KIND } from './size'

/** A ballpoint that has been lying about. Rolling it, and above all turning it, brings the ink down. */
export interface Ball { dist: number; turn: number; caught: boolean }
export const freshBall = (): Ball => ({ dist: 0, turn: 0, caught: false })
export const warmBall = (): Ball => ({ dist: 999, turn: 99, caught: true })

const LOOPS = 2.35 * Math.PI * 2
/** 0 bone dry .. 1 it bites. */
export const warmth = (b: Ball) => (b.caught ? 1 : Math.max(b.dist / 340, Math.min(b.turn / LOOPS, b.dist / 75)))

export interface StrokeOptions {
  seed: number
  ball?: Ball
  /** A stylus really lying on its side. */
  tilt?: number
  /** Only the groove, as it comes through from a sheet above. */
  through?: { gain: number; blur: number }
}

export interface Stroke {
  readonly pen: PenSpec
  /** Millimetres so far. */
  arc: number
  speed: number
  pressure: number
  /** What is reaching the paper right now, about 0..1. The sound listens to this. */
  flow: number
  /** 0 on the point .. 1 on the side of the lead. */
  tilt: number
  radius: number
  /** Arc length at which a dry ball started to write, or -1. */
  caughtAt: number
  add(x: number, y: number, t: number, pressure?: number): void
  end(): void
  /** Segments that push wet ink about: [from, to) in the field's queue. */
  readonly smears: boolean
}

const CHISEL = (62 * Math.PI) / 180
const NIB = (48 * Math.PI) / 180

export function stroke(f: Field, pen: PenSpec, o: StrokeOptions): Stroke {
  const kind = KIND[pen.kind]
  const ball = o.ball ?? warmBall()
  const thr = o.through
  const seed = o.seed
  let has = 0
  let px = 0, py = 0, pt = 0
  let before = 0
  let tx = 0, ty = 0
  let mx = 0, my = 0, pace = 0
  let r0 = 0, f0 = 0
  let rest = 0
  let arcCatch = -1
  let lx = 0, ly = 0

  const s: Stroke = {
    pen, arc: 0, speed: 90, pressure: 0.5, flow: 0, tilt: o.tilt ?? 0, radius: 0.2, caughtAt: -1, smears: pen.kind === 'marker',
    add(x, y, t, pressure = -1) {
      if (!has) {
        has = 1
        px = x; py = y; pt = t
        s.pressure = pressure >= 0 ? pressure : 0.62
        shape(0, 1, 0)
        r0 = s.radius; f0 = s.flow
        dot(x, y, touchDown())
        return
      }
      const dx = x - px, dy = y - py
      const len = Math.hypot(dx, dy)
      const dt = Math.max(1e-4, t - pt)
      if (len < 0.012) { linger(Math.min(dt, 0.6)); pt = t; return }
      const v = len / dt
      s.speed += (v - s.speed) * (1 - Math.exp(-dt / 0.028))
      if (has === 1) { s.speed = v; mx = dx / len; my = dy / len; lx = mx; ly = my }
      const want = pressure >= 0 ? pressure : 0.52 + 0.3 * Math.exp(-s.speed / 110)
      s.pressure += (want - s.pressure) * (1 - Math.exp(-dt / 0.05))

      // The direction we leave this point in: half the bend again past the chord, as on a circle. Sharp corners stay
      // sharp, and nothing waits for the next point, so the line always ends exactly under the pen.
      const cx = dx / len, cy = dy / len
      const bend = has > 1 ? Math.atan2(lx * cy - ly * cx, lx * cx + ly * cy) : 0
      const soft = clamp((1.7 - Math.abs(bend)) / 0.7)
      const swing = bend * soft * (len / (len + before))
      const co = Math.cos(swing), si = Math.sin(swing)
      const ex = cx * co - cy * si, ey = cx * si + cy * co
      const corner = Math.abs(bend) > 1.7
      if (has === 1 || soft < 0.3 || tx * cx + ty * cy < 0.35) { tx = cx; ty = cy }
      if (corner && kind === KIND.ball && ball.caught) dot(px, py, 0.35)
      // scribbling back and forth works a ball loose about as well as loops do
      if (corner && kind === KIND.ball && !ball.caught) ball.turn += Math.abs(bend) * 0.7
      curve(px, py, tx, ty, x, y, ex, ey, len)
      tx = ex; ty = ey; lx = cx; ly = cy
      before = len
      px = x; py = y; pt = t
      rest = 0
      has++
    },
    end() {
      if (!has) return
      if (has === 1) dot(px, py, kind === KIND.ball ? 0.7 : 0.8)
      else if (kind === KIND.gel || kind === KIND.glitter) dot(px, py, 0.4)
      else if (kind === KIND.nib) dot(px, py, 0.32)
    },
  }

  function touchDown() {
    if (kind === KIND.ball) return ball.caught ? 0.3 : 0
    if (kind === KIND.lead) return 0.15
    if (kind === KIND.marker) return 0
    return 0.2
  }

  /** Width and flow for a direction, from speed and pressure. */
  function shape(ux: number, uy: number, ds: number) {
    const v = s.speed, p = s.pressure
    const slow = (k: number) => Math.exp(-v / k)
    switch (pen.kind) {
      case 'ball': {
        const w = warmth(ball)
        const surge = arcCatch >= 0 ? Math.exp(-(s.arc - arcCatch) / 5) : 0
        s.radius = 0.215 + 0.07 * p + 0.055 * surge
        s.flow = ball.caught ? Math.min(1, arcCatch >= 0 ? 0.35 + (s.arc - arcCatch) / 1.6 : 1) * (1.02 - 0.3 * clamp((v - 500) / 900)) + 0.4 * surge
          : 0.05 + 0.42 * w * w
        break
      }
      case 'gel': s.radius = 0.285 + 0.085 * slow(60) + 0.04 * p; s.flow = 0.74 + 0.8 * slow(70); break
      case 'glitter': s.radius = 0.38 + 0.09 * slow(60) + 0.03 * p; s.flow = 0.7 + 0.6 * slow(70); break
      case 'felt': s.radius = 0.56 + 0.14 * slow(80) + 0.12 * p; s.flow = clamp(1.12 - v / 1100, 0.3, 1.1); break
      case 'marker': {
        const across = Math.abs(ux * Math.sin(CHISEL) + uy * Math.cos(CHISEL))
        s.radius = 0.62 + 1.75 * across
        s.flow = clamp(1 - v / 3200, 0.55, 1) * 0.92
        break
      }
      case 'nib': {
        const across = Math.abs(ux * Math.sin(NIB) + uy * Math.cos(NIB))
        s.radius = (0.175 + 0.28 * slow(150) + 0.1 * p) * (0.68 + 0.62 * across)
        s.flow = 0.5 + 0.75 * slow(120)
        break
      }
      case 'lead': {
        if (o.tilt === undefined) {
          const k = 1 - Math.exp(-ds / 45)
          mx += (ux - mx) * k; my += (uy - my) * k
          pace += (v - pace) * (1 - Math.exp(-ds / 30))
          const net = Math.hypot(mx, my)
          const on = s.tilt > 0.5 ? net < 0.86 && pace > 60 : net < 0.6 && pace > 130
          s.tilt = clamp(s.tilt + (on ? 1 : -1) * ds * 0.011)
        }
        const k = s.tilt * s.tilt * (3 - 2 * s.tilt)
        const across = 0.35 + 0.65 * Math.abs(ux * 0.88 + uy * -0.47)
        s.radius = (0.23 + 0.14 * p) * (1 - k) + (2.7 * across + 0.5) * k
        s.flow = clamp(1.05 - v / 5000, 0.6, 1)
        break
      }
    }
  }

  function curve(x0: number, y0: number, ax: number, ay: number, x1: number, y1: number, bx: number, by: number, len: number) {
    const bend = Math.acos(clamp(ax * bx + ay * by, -1, 1))
    const n = Math.max(1, Math.min(40, Math.ceil(Math.max(len / pen.step, bend / 0.16))))
    let ox = x0, oy = y0, dirx = ax, diry = ay
    for (let i = 1; i <= n; i++) {
      const u = i / n, u2 = u * u, u3 = u2 * u
      const h1 = u3 - 2 * u2 + u, h2 = -2 * u3 + 3 * u2, h3 = u3 - u2
      const nx = i === n ? x1 : x0 + (x1 - x0) * h2 + len * (ax * h1 + bx * h3)
      const ny = i === n ? y1 : y0 + (y1 - y0) * h2 + len * (ay * h1 + by * h3)
      const dx = nx - ox, dy = ny - oy, ds = Math.hypot(dx, dy)
      if (ds < 1e-4) continue
      const ux = dx / ds, uy = dy / ds
      if (kind === KIND.ball && !ball.caught) {
        ball.dist += ds
        ball.turn += Math.acos(clamp(ux * dirx + uy * diry, -1, 1))
        if (warmth(ball) >= 1) { ball.caught = true; arcCatch = s.caughtAt = s.arc }
      }
      shape(ux, uy, ds)
      segment(ox, oy, nx, ny, r0, s.radius, f0, s.flow)
      s.arc += ds
      r0 = s.radius; f0 = s.flow
      ox = nx; oy = ny; dirx = ux; diry = uy
    }
  }

  /** Standing still. Wet pens keep giving, and the spot grows the way a spot does: quickly, then hardly. */
  function linger(dt: number) {
    if (kind === KIND.ball || kind === KIND.lead) return
    s.speed *= Math.exp(-dt / 0.06)
    const stood = rest
    rest += dt
    if (rest > 6) return
    const rate = kind === KIND.gel || kind === KIND.glitter ? 0.42 : kind === KIND.felt ? 0.5 : kind === KIND.nib ? 0.55 : 0.12
    const grow = 1 + (kind === KIND.felt ? 0.9 : kind === KIND.marker ? 0.05 : 0.65) * (1 - Math.exp(-(stood + dt / 2) / 0.9))
    dot(px, py, rate * dt * (0.4 + 0.6 * Math.exp(-stood)), grow)
  }

  function dot(x: number, y: number, amount: number, grow = 1) {
    if (amount <= 0) return
    segment(x, y, x, y, s.radius * grow, s.radius * grow, amount, amount)
  }

  function segment(x0: number, y0: number, x1: number, y1: number, ra: number, rb: number, fa: number, fb: number) {
    const i = f.push()
    const a = f.ink, g = f.groove
    a[i] = g[i] = x0; a[i + 1] = g[i + 1] = y0; a[i + 2] = g[i + 2] = x1; a[i + 3] = g[i + 3] = y1
    a[i + 4] = ra; a[i + 5] = rb; a[i + 6] = fa; a[i + 7] = fb
    a[i + 8] = g[i + 8] = s.arc; a[i + 9] = g[i + 9] = seed; a[i + 10] = g[i + 10] = kind; a[i + 11] = g[i + 11] = s.pressure
    const still = x0 === x1 && y0 === y1
    a[i + 12] = pen.ink[0]; a[i + 13] = pen.ink[1]; a[i + 14] = pen.ink[2]
    a[i + 15] = s.tilt
    // the groove does not care how wide the ink is
    const hard = kind === KIND.lead ? 1 - s.tilt * 0.98 : 1
    const point = kind === KIND.lead || kind === KIND.nib || kind === KIND.gel || kind === KIND.glitter ? 0.24 : kind === KIND.ball ? 0.23 : ra
    g[i + 4] = g[i + 5] = point; g[i + 6] = fa; g[i + 7] = fb
    g[i + 12] = pen.dent * hard * (still ? 0.25 * fa : 1) * Math.pow(s.pressure, 1.4) * 1.9 * (thr?.gain ?? 1)
    g[i + 13] = thr?.blur ?? 1
    g[i + 14] = thr ? 0 : 1
    g[i + 15] = 0
    f.touch(x0, y0, x1, y1, Math.max(ra, rb), pen.wet)
  }
  return s
}
