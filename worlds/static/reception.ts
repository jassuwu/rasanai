import * as THREE from 'three/webgpu'
import { abs, clamp, dot, exp, float, floor, fract, hash, mix, mod, sin, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { clamp as clip, damp, smooth, wander } from '@core/feel'
import { reducedMotion } from '@core/stage'
import { testCard, weatherMap } from './programmes'
import { picture } from '@core/picture'

/** Ten stops on the channel dial: 1 to 9 and U. Only one of them still has a transmitter behind it at this hour. */
export const STOPS = 10
const CARD = 1
const FILM = { columns: 16, rows: 15, frames: 240, rate: 10 }

/** Where between this stop and the next one the picture sits. Every gap is a little different. */
export const between = (stop: number) => 0.42 + 0.16 * ((((((stop % STOPS) + STOPS) % STOPS) * 37) % 10) / 10)

export interface Reception {
  u: { snow: any }
  /** rgb of the programme and, in alpha, how much of it gets through. `s` is the raster, y down. */
  signal(s: any, line: any, seed: any, t: any): any
  /** Where the dial stands, in stops, 0..10 and round again. */
  dial: number
  level: number
  /** 0..1 how much of something is coming through between the channels, and which of the two it is. */
  ghost: number
  ghostIs: 'film' | 'map'
  /** 0..1 the test card's own strength. */
  card: number
  /** 1 as the dial lands somewhere else, gone 0.3 s later: the set lets go of the picture and catches it again. */
  jolt: number
  /** How bright the snow is at a height: a dark bar climbs through it while there is nothing to hold on to. */
  bar(s: any): any
  /** Seconds the dial has stood still between two channels. */
  waited: number
  step(dt: number, t: number): void
}

export async function reception(): Promise<Reception> {
  const film = await picture('/worlds/static/film.webp').catch(() => null)
  if (film) { film.flipY = false; film.colorSpace = THREE.NoColorSpace; film.generateMipmaps = false; film.minFilter = THREE.LinearFilter }
  const card = testCard()
  const map = weatherMap()
  const u = {
    snow: uniform(1), card: uniform(0), film: uniform(0), map: uniform(0),
    roll: uniform(0), tear: uniform(0), tearAt: uniform(0.4), frame: uniform(0), slide: uniform(0), colour: uniform(0),
    bar: uniform(0), barAt: uniform(0),
  }
  const blank = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255]), 1, 1)
  blank.needsUpdate = true
  const reel = texture(film ?? blank)
  const still = texture(card)
  const chart = texture(map)

  let mood = 0
  let seen = 0
  let previous = 4
  let place = 4
  let climb = 0
  const me: Reception = {
    u, dial: 4, level: 0.3, ghost: 0, ghostIs: 'map', card: 0, waited: 0, jolt: 0,
    bar: (s) => float(1).sub(exp(fract(s.y.add(u.barAt)).sub(0.5).mul(7).pow(2).negate()).mul(u.bar)),
    signal(s, line, seed, t) {
      // A weak station loses its line sync first, then its hold on the frame.
      const jitter = hash(line.add(seed.mul(911))).sub(0.5).mul(u.tear).mul(0.022)
      const bend = exp(abs(s.y.sub(u.tearAt)).mul(-16)).mul(u.tear).mul(0.11)
      const sway = sin(s.y.mul(9).add(t.mul(1.7))).mul(u.tear).mul(0.012)
      const y = fract(s.y.add(u.roll))
      const x = s.x.add(jitter).add(bend).add(sway)
      const at = vec2(clamp(x, 0.002, 0.998), y)
      const bar = smoothstep(0.0, 0.018, y).mul(smoothstep(1, 0.985, y)).mul(smoothstep(-0.004, 0.004, x)).mul(smoothstep(1.004, 0.996, x))
      // the same signal arrives twice, the second time off the side of a hill
      const twice = (pic: any, p: any) => pic.sample(p).rgb.mul(0.76).add(pic.sample(vec2(clamp(p.x.sub(0.034), 0.002, 0.998), p.y)).rgb.mul(0.3)).sub(pic.sample(vec2(clamp(p.x.sub(0.012), 0.002, 0.998), p.y)).rgb.mul(0.1))
      const cardPic = twice(still, at).mul(0.86)
      const mapPic = twice(chart, vec2(fract(at.x.mul(0.8).add(u.slide)), at.y)).mul(0.72)
      const frameAt = (p: any, n: any) => {
        const cell = vec2(mod(n, FILM.columns), floor(n.div(FILM.columns)))
        return reel.sample(cell.add(clamp(p, 0.012, 0.988)).div(vec2(FILM.columns, FILM.rows))).r
      }
      const n = floor(u.frame)
      const filmLuma = frameAt(at, n).mul(0.8).add(frameAt(at.sub(vec2(0.03, 0)), n).mul(0.26))
      const filmPic = vec3(filmLuma.pow(1.7).mul(0.62))
      const total = u.card.add(u.film).add(u.map).max(1e-4)
      const pic = cardPic.mul(u.card).add(filmPic.mul(u.film)).add(mapPic.mul(u.map)).div(total)
      const grey = dot(pic, vec3(0.3, 0.59, 0.11))
      return vec4(mix(vec3(grey), pic, u.colour).mul(bar), total.mul(1.1))
    },
    step(dt, t) {
      const d = ((me.dial % STOPS) + STOPS) % STOPS
      const slot = Math.floor(d)
      const f = d - slot
      const fromStop = Math.min(f, 1 - f)

      let off = Math.abs(d - CARD)
      off = Math.min(off, STOPS - off)
      me.card = Math.exp(-((off / 0.2) ** 2)) * (0.76 + 0.1 * wander(t * 0.4, 21))

      // Between two channels. It wants patience: any real movement of the dial starts it over.
      const adrift = fromStop > 0.22
      const moved = Math.abs(me.dial - previous)
      previous = me.dial
      me.waited = adrift ? Math.max(0, me.waited + dt - moved * 60) : Math.max(0, me.waited - dt * 9)
      if (adrift) me.ghostIs = slot % 2 ? 'film' : 'map'
      const best = between(slot)
      const aim = Math.exp(-(((f - best) / 0.17) ** 2))
      // first a shape you are not sure of, then most of a picture, and it always slips again
      const near = smooth(me.waited, 0.9, 6) * 0.52 + smooth(me.waited, 7, 19) * 0.56
      mood = 0.76 + 0.26 * wander(t * 0.16, 11) + 0.18 * wander(t * 0.7, 12)
      me.ghost = damp(me.ghost, adrift ? clip(near * aim * mood, 0, 0.86) : 0, adrift ? 1.6 : 7, dt)

      // Every new place on the dial tears and rolls once, and for that moment whatever is out there comes straight through.
      const now = adrift ? slot + 0.5 : Math.floor(d + 0.5) % STOPS
      if (now !== place) { place = now; me.jolt = 1 }
      else me.jolt = Math.max(0, me.jolt - dt / 0.3)
      const jolt = me.jolt * me.jolt * (3 - 2 * me.jolt)
      if (me.card < 0.3) me.ghost = Math.max(me.ghost, 0.62 * jolt)

      u.card.value = me.card
      u.film.value = me.ghostIs === 'film' ? me.ghost : 0
      u.map.value = me.ghostIs === 'map' ? me.ghost : 0
      u.colour.value = me.card > 0.5 ? smooth(me.card, 0.5, 0.7) * 0.85 : me.ghostIs === 'map' ? me.ghost * 0.9 : 0
      const got = Math.max(me.card, me.ghost)
      u.snow.value = 1.12 - got * 1.12
      const loose = me.ghost > 0.02 ? 1 : 1 - smooth(me.card, 0.3, 0.6)
      u.tear.value = got < 0.01 ? 0 : loose * (0.35 + 0.65 * Math.max(0, wander(t * 0.5, 13))) + 0.05
      u.tear.value = Math.max(u.tear.value, jolt * (reducedMotion ? 0.3 : 1.7))
      u.tearAt.value = 0.5 + 0.5 * wander(t * 0.23, 14)
      // the frame holds, holds, then lets go and rolls once
      const slip = me.ghost > 0.02 ? smooth(wander(t * 0.11, 15), 0.35, 0.6) : me.card > 0.03 && me.card < 0.4 ? 0.7 : 0
      seen += dt * slip * 0.42
      if (slip < 0.02) seen = damp(seen, Math.round(seen), 5, dt)
      u.roll.value = (((seen - (reducedMotion ? 0 : 0.7) * jolt) % 1) + 1) % 1
      climb = (climb + dt * (reducedMotion ? 0.08 : 0.21 + 2.2 * jolt)) % 1
      u.barAt.value = climb
      u.bar.value = damp(u.bar.value, (adrift ? 0.42 : 0.1) * (1 - got * 0.6), 5, dt)
      if (jolt > 0) u.bar.value = Math.max(u.bar.value, 0.7 * jolt)
      u.frame.value = (t * FILM.rate) % FILM.frames
      u.slide.value = (t * 0.0045) % 1
      me.level = 0.27 * u.snow.value + got * 0.3
    },
  }
  void float
  return me
}
