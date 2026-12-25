import * as THREE from 'three/webgpu'
import { smooth } from '@core/feel'
import { CELL, D, GRAIN_VOLUME, GRID, HALF, LAYER, heap, mouth } from './units'
import type { Activity, Collider } from './grains'

const N = GRID * GRID
/** Tangents of the slope at which rice lets go, and at which it stops. */
const LETS_GO = 0.66
const HOLDS = 0.5
/** Loose rice packs a little, so it heaves by less than what is pushed into it. */
const PACKS = 0.72

/**
 * The deep rice under the live grains: a column of height per cell. It gives way under the hand, heaves by exactly what
 * the hand displaces, caves in when the hand leaves, and slides like a sandpile.
 */
export function makeBed() {
  const now = new Float32Array(N)
  const pairs = new Float32Array(N * 2)
  const inside = new Uint8Array(N)
  const flowing = new Uint8Array(N)
  const lo = new Float32Array(N), hi = new Float32Array(N)
  const taken = new Float32Array(N), takenBefore = new Float32Array(N)
  const heave = new Float32Array(N), hollow = new Float32Array(N)
  const wide = new Float32Array(N), scratch = new Float32Array(N)
  const drag = new Float32Array(N)
  const loose = new Float32Array(N)
  /** How far the skin of the arm has drawn the surface down with it, and what is left to come back. */
  const dent = new Float32Array(N), mask = new Float32Array(N), level = new Float32Array(N)
  let still = 0
  let owed = 0
  let area = 0
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const x = (i + 0.5) * CELL - HALF, z = (j + 0.5) * CELL - HALF, k = i + j * GRID
    const edge = mouth(Math.atan2(z, x))
    inside[k] = Math.hypot(x, z) < edge - CELL * 0.3 ? 1 : 0
    now[k] = heap(x, z)
    area += inside[k]
    if (!inside[k]) now[k] = -0.012
    pairs[k * 2] = pairs[k * 2 + 1] = now[k]
  }
  spread(now)
  let flip = 0
  let first = true
  let busy = 90

  /** Outside the mouth copies the nearest inside height, so slopes at the edge are honest. */
  function spread(a: Float32Array) {
    for (let j = 1; j < GRID - 1; j++) for (let i = 1; i < GRID - 1; i++) {
      const k = i + j * GRID
      if (inside[k]) continue
      let s = 0, m = 0
      for (const o of near) if (inside[k + o]) { s += a[k + o]; m++ }
      if (m) a[k] = s / m
    }
  }

  function blur(src: Float32Array, dst: Float32Array, r: number) {
    const w = 1 / (2 * r + 1)
    for (let j = 0; j < GRID; j++) {
      let s = 0
      const row = j * GRID
      for (let i = -r; i <= r; i++) s += src[row + Math.min(GRID - 1, Math.max(0, i))]
      for (let i = 0; i < GRID; i++) {
        scratch[row + i] = s * w
        s += src[row + Math.min(GRID - 1, i + r + 1)] - src[row + Math.max(0, i - r)]
      }
    }
    for (let i = 0; i < GRID; i++) {
      let s = 0
      for (let j = -r; j <= r; j++) s += scratch[i + GRID * Math.min(GRID - 1, Math.max(0, j))]
      for (let j = 0; j < GRID; j++) {
        dst[i + j * GRID] = s * w
        s += scratch[i + GRID * Math.min(GRID - 1, j + r + 1)] - scratch[i + GRID * Math.max(0, j - r)]
      }
    }
  }

  function stamp(c: Collider) {
    const len = c.a.distanceTo(c.b)
    const steps = Math.max(1, Math.ceil(len / (Math.min(c.ra, c.rb) * 0.6)))
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const x = c.a.x + (c.b.x - c.a.x) * t, y = c.a.y + (c.b.y - c.a.y) * t, z = c.a.z + (c.b.z - c.a.z) * t, r = c.ra + (c.rb - c.ra) * t
      const i0 = Math.max(1, Math.floor((x - r + HALF) / CELL)), i1 = Math.min(GRID - 2, Math.floor((x + r + HALF) / CELL))
      const j0 = Math.max(1, Math.floor((z - r + HALF) / CELL)), j1 = Math.min(GRID - 2, Math.floor((z + r + HALF) / CELL))
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5) * CELL - HALF - x, dz = (j + 0.5) * CELL - HALF - z, d2 = r * r - dx * dx - dz * dz
        if (d2 <= 0) continue
        const h = Math.sqrt(d2), k = i + j * GRID
        if (y - h < lo[k]) lo[k] = y - h
        if (y + h > hi[k]) hi[k] = y + h
      }
    }
  }

  const api = {
    pairs, now,
    /** The hand is in the live grains or deeper. */
    touched: false,
    /** Air under the lowest finger, metres. */
    gap: 1,
    /** Nothing here is sliding, sinking or filling. */
    resting: false,
    /** 0..1: how much the heap round the arm still has to settle after the hand has moved in it. */
    giving: 0,
    /** Where the arm goes into the rice. */
    at: new THREE.Vector2(),
    heightAt(x: number, z: number) {
      const i = Math.min(GRID - 1, Math.max(0, Math.floor((x + HALF) / CELL))), j = Math.min(GRID - 1, Math.max(0, Math.floor((z + HALF) / CELL)))
      return now[i + j * GRID]
    },
    /** `sink` is how fast the hand travels along its own length, metres per second, positive going in. `stir` 0..1. */
    step(dt: number, colliders: Collider[], sink: number, aside: number, stir: number, activity: Activity) {
      for (let k = 0; k < N; k++) pairs[k * 2] = now[k] - drag[k]
      let handNear = false
      for (const c of colliders) if (Math.min(c.a.y - c.ra, c.b.y - c.rb) < 0.09) { handNear = true; break }
      lo.fill(9); hi.fill(-9)
      if (handNear) for (const c of colliders) stamp(c)
      api.gap = 1
      if (handNear) for (let k = 0; k < N; k++) if (inside[k] && lo[k] - now[k] < api.gap) api.gap = lo[k] - now[k]
      api.touched = api.gap < D * 2.6

      if (activity.fresh) {
        const d = activity.deposit
        for (let k = 0; k < N; k++) if (d[k] !== 0) { busy = Math.max(busy, 20); hollow[k] -= d[k] * GRAIN_VOLUME; d[k] = 0 }
        activity.fresh = false
      }
      // What the bed swallowed comes back as a rise of the whole sack, too slow to see.
      owed += activity.owed * GRAIN_VOLUME; activity.owed = 0
      if (owed > 0 && !api.touched) { const m = Math.min(owed, area * dt * 0.0012); owed -= m; if (owed < 1e-4) owed = 0; else busy = Math.max(busy, 2); for (let k = 0; k < N; k++) if (inside[k]) now[k] += m / area }
      still = api.touched || busy > 0 ? 0 : still + 1
      api.resting = still > 30
      if (api.resting) { for (let k = 0; k < N; k++) pairs[k * 2 + 1] = pairs[k * 2]; return }

      if (handNear) blur(now, wide, 9)
      heave.fill(0)
      let any = false
      const pressed = 1 - smooth(-api.gap, 0.045, 0.09)
      for (let k = 0; k < N; k++) {
        const l = lo[k]
        let t = 0
        if (l < 8) {
          t = Math.max(0, Math.min(hi[k], now[k] + LAYER * 0.5) - l)
          // Pressed from above, close to the surface: the bed must make room for the grains caught beneath. Once the hand
          // is well in, the arm only passes through, and the rice stands up against it on every side.
          if (pressed > 0 && inside[k] && hi[k] > now[k] && l > wide[k] - 0.024) {
            const want = Math.max(l - D * 1.4, wide[k] - 0.026)
            if (want < now[k]) { const m = (now[k] - want) * Math.min(1, dt * 40) * pressed; now[k] -= m; heave[k] += m; any = true }
          }
        }
        const change = first ? 0 : t - takenBefore[k]
        taken[k] = t
        if (change > 0) { heave[k] += change * PACKS; any = true } else if (change < 0) hollow[k] -= change * PACKS
        takenBefore[k] = t
      }
      first = false
      if (any) {
        busy = 90
        blur(heave, heave, 13)
        blur(heave, heave, 10)
        for (let k = 0; k < N; k++) if (heave[k] > 1e-7 && inside[k]) now[k] += heave[k]
      }
      // What was held open below falls in from above, spreading as it climbs.
      blur(hollow, hollow, 2)
      let cx = 0, cz = 0, cn = 0
      const fall = 1 - Math.exp(-dt * 9), rise = 1 - Math.exp(-dt * 3)
      for (let k = 0; k < N; k++) {
        const h = hollow[k]
        if (h > 1e-6 || h < -1e-6) { busy = Math.max(busy, 40); const m = h * (h > 0 ? fall : rise); hollow[k] = h - m; if (inside[k]) now[k] -= m }
        // the skin of the arm drags its neighbours along
        let pull = 0
        mask[k] = 0
        if (lo[k] < 8 && hi[k] > now[k] && lo[k] < now[k] - 0.01) { pull = Math.max(-0.003, Math.min(0.006, sink * 0.05)); mask[k] = 1; cx += k % GRID; cz += (k / GRID) | 0; cn++ }
        loose[k] = Math.max(loose[k] * Math.exp(-dt * 5), lo[k] < 8 && hi[k] > now[k] ? stir : 0)
        heave[k] = pull
      }
      blur(heave, heave, 3)
      const follow = 1 - Math.exp(-dt * 12)
      for (let k = 0; k < N; k++) drag[k] += (heave[k] * 2.2 - drag[k]) * follow
      blur(loose, loose, 2)
      settle(dt, sink, aside, cn, cx, cz)

      if (busy-- <= 0) { busy = 0; for (let k = 0; k < N; k++) pairs[k * 2 + 1] = now[k] - drag[k]; return }
      // sandpile: nothing moves until it is too steep, then it runs until it is not
      for (let pass = 0; pass < 5; pass++) {
        flip = (flip + 1) & 3
        slide(flip & 1 ? 1 : GRID, flip & 2 ? 1 : 0, 1)
        slide(flip & 1 ? GRID : 1, flip & 2 ? 1 : 0, 1)
        slide(flip & 1 ? GRID + 1 : GRID - 1, 0, Math.SQRT2)
      }
      spread(now)
      for (let k = 0; k < N; k++) pairs[k * 2 + 1] = now[k] - drag[k]
    },
  }
  return api

  /**
   * The heap does not close round a wrist at once. The skin draws a funnel down with it, and when the hand has stopped
   * the rice creeps back into it for a second or two.
   */
  function settle(dt: number, sink: number, slide: number, cells: number, cx: number, cz: number) {
    const going = Math.abs(sink) + slide * 0.6
    if (cells > 4) {
      const x = (cx / cells + 0.5) * CELL - HALF, z = (cz / cells + 0.5) * CELL - HALF
      if (api.giving < 0.02) api.at.set(x, z)
      else { const k = 1 - Math.exp(-dt * 12); api.at.x += (x - api.at.x) * k; api.at.y += (z - api.at.y) * k }
      api.giving = Math.min(1, api.giving + going * dt * 9)
    }
    // It lets go fast at first and then more and more slowly, and not while it is still being pushed about.
    api.giving *= Math.exp(-dt * (cells > 4 ? (going > 0.03 ? 0.6 : 1.15) : 5))
    if (api.giving < 0.03 && going < 0.01) api.giving = 0
    const pull = cells > 4 ? Math.max(0, sink) * dt * 0.24 + slide * dt * 0.08 : 0
    const back = going < 0.03 || cells <= 4 ? 1 - Math.exp(-dt * 1.3) : 0
    // Once the hand is still the rice comes back to it, up to a dimple below what lies further out.
    const close = cells > 4 && going < 0.05 && api.giving > 0 ? 1 - Math.exp(-dt * 2.2 * smooth(api.giving, 0, 0.35)) : 0
    if (pull > 0 || close > 0) { blur(mask, mask, 7); blur(mask, mask, 5) }
    if (close > 0) blur(now, level, 21)
    let sum = 0
    for (let k = 0; k < N; k++) {
      let m = 0
      if (pull > 0 && mask[k] > 0.004 && inside[k]) { const w = Math.min(1, mask[k] * 3.2); m = Math.max(0, Math.min(pull * w, 0.021 * w - dent[k])) }
      if (back > 0 && dent[k] > 1e-5) m -= dent[k] * back
      dent[k] += m
      if (close > 0 && inside[k] && mask[k] > 0.004) { const low = level[k] - 0.002 - now[k]; if (low > 0) m -= low * close * Math.min(1, mask[k] * 4) }
      if (m === 0) continue
      now[k] -= m; sum += m
    }
    if (sum === 0) return
    busy = Math.max(busy, 30)
    // What goes down by the wrist is what the rest of the sack rises by, too little to see.
    const rest = sum / area
    for (let k = 0; k < N; k++) if (inside[k]) now[k] += rest
  }

  function slide(o: number, reverse: number, far: number) {
    const run = CELL * far
    const from = GRID + 1, to = N - GRID - 1
    for (let s = from; s < to; s++) {
      const k = reverse ? to + from - 1 - s : s
      if (!inside[k] || !inside[k + o]) continue
      const d = now[k] - now[k + o]
      const steep = d < 0 ? -d : d
      // Nothing gentler than this can move, whatever its history.
      if (steep < HOLDS * run * 0.4) { flowing[k] = 0; continue }
      const ease = 1 - 0.55 * Math.max(loose[k], loose[k + o])
      const moving = flowing[k] | flowing[k + o]
      const limit = (moving ? HOLDS : LETS_GO) * run * ease
      if (steep > limit) {
        const m = (steep - HOLDS * run * ease) * (d < 0 ? -0.22 : 0.22)
        now[k] -= m; now[k + o] += m
        flowing[k] = flowing[k + o] = 1
      } else if (moving && steep < HOLDS * run * ease * 0.9) { flowing[k] = 0 }
    }
  }
}
const near = [1, -1, GRID, -GRID, GRID + 1, GRID - 1, -GRID + 1, -GRID - 1]
