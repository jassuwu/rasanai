// From the pointer to a line on the ground, with nothing in it to draw: a hand with weight, the lean of the guide, and
// flour that flies on a little the way the hand was going. Pure, so that bench/trail.ts can draw with it a thousand times.
import { clamp } from '@core/feel'
import type { Guide } from './guide'

export interface Follow {
  /** where the fingers should be now */
  x: number
  z: number
  /** the way they are going, unit or zero, and how fast */
  dx: number
  dz: number
  run: number
  /** how far the wrist still is from what was asked */
  off: number
  step(dt: number, wantX: number, wantZ: number, drawing: boolean, hurry: boolean): void
}

export function makeFollow(guide: Guide, x = 0.12, z = 0.12): Follow {
  let ax = x, az = z, vx = 0, vz = 0, px = x, pz = z, lx = 0, lz = 0, hx = 0, hz = 0
  const f: Follow = {
    x, z, dx: 0, dz: 0, run: 0, off: 0,
    step(dt, wx, wz, drawing, hurry) {
      // while it draws, the arm leads a little: it is already going where the pointer is going
      const k = 1 - Math.exp(-dt * 20), w = drawing ? 25 : hurry ? 38 : 13, ahead = drawing ? 0.35 : 0
      const sx = dt > 0 ? (wx - px) / dt : 0, sz = dt > 0 ? (wz - pz) / dt : 0, q = Math.min(1, 2.2 / (Math.hypot(sx, sz) + 1e-6))
      lx += (sx * q - lx) * k; lz += (sz * q - lz) * k
      px = wx; pz = wz
      const n = Math.max(1, Math.ceil(dt * 125)), h = dt / n
      for (let i = 0; i < n; i++) {
        vx += ((wx - ax) * w * w + (lx * ahead - vx) * 2 * w) * h
        vz += ((wz - az) * w * w + (lz * ahead - vz) * 2 * w) * h
        const v = Math.hypot(vx, vz)
        if (v > 2.2) { vx *= 2.2 / v; vz *= 2.2 / v }
        ax += vx * h; az += vz * h
      }
      const d = 1 - Math.exp(-dt * 16)
      hx += (vx - hx) * d; hz += (vz - hz) * d
      f.run = Math.hypot(hx, hz)
      const going = f.run > 0.012
      f.dx = going ? hx / f.run : 0; f.dz = going ? hz / f.run : 0
      f.off = Math.hypot(wx - ax, wz - az)
      f.x = ax; f.z = az
      guide.lean(f, drawing, dt)
    },
  }
  return f
}

export interface Fall {
  /** where flour let go now will land, and where it landed a frame ago: everything in between is covered too */
  x: number
  z: number
  px: number
  pz: number
  /** the smoothed speed of the pinch */
  vx: number
  vz: number
  speed: number
  step(dt: number, x: number, z: number, seconds: number): void
}

/** The gap between two frames can never be more than the way the hand went: the throw is a smooth speed, not one frame's. */
export function makeFall(): Fall {
  let lx = NaN, lz = 0
  const f: Fall = {
    x: 0, z: 0, px: 0, pz: 0, vx: 0, vz: 0, speed: 0,
    step(dt, x, z, seconds) {
      if (Number.isNaN(lx)) { lx = x; lz = z; f.x = x; f.z = z }
      const k = 1 - Math.exp(-dt * 24), i = dt > 0 ? 1 / dt : 0
      f.vx += (clamp((x - lx) * i, -2.5, 2.5) - f.vx) * k; f.vz += (clamp((z - lz) * i, -2.5, 2.5) - f.vz) * k
      f.speed = Math.hypot(f.vx, f.vz)
      lx = x; lz = z
      f.px = f.x; f.pz = f.z
      f.x = x + f.vx * seconds * 0.35; f.z = z + f.vz * seconds * 0.35
    },
  }
  return f
}
