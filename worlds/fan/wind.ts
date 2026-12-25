// The air in the room. One function, so the curtain, the ribbon, the hair and the dust all feel the same fan.
import { Vector3 } from 'three/webgpu'
import { drift, wander } from '@core/feel'

export interface Air { hub: Vector3; axis: Vector3; right: Vector3; power: number; time: number; night: number; breath: number }

/** The way in from the window. */
const INWARD = new Vector3(-0.574, 0, 0.819)

export function makeAir(): Air {
  return { hub: new Vector3(), axis: new Vector3(0, 0, 1), right: new Vector3(1, 0, 0), power: 0, time: 0, night: 1, breath: 0 }
}

/** Metres per second at a point. `power` 1 is key 3. */
export function wind(a: Air, x: number, y: number, z: number, out: Vector3) {
  const qx = x - a.hub.x, qy = y - a.hub.y, qz = z - a.hub.z
  const along = qx * a.axis.x + qz * a.axis.z
  const side = qx * a.right.x + qz * a.right.z
  const lat = Math.hypot(side, qy)
  const t = a.time
  // The night breathes in through the window all the time.
  const n = (0.26 + 0.34 * drift(t * 0.13, 5) + 0.12 * drift(t * 0.41 + x * 0.6 + y * 0.4, 6)) * a.night
  // A long note, and the whole window breathes with it.
  const b = n + a.breath
  let vx = INWARD.x * b + 0.05 * drift(t * 0.3 + y, 7), vy = 0.03 * drift(t * 0.23 + x, 8), vz = INWARD.z * b
  const U = a.power * 6.6
  if (U > 0.02) {
    if (along > 0) {
      const wide = 0.155 + along * 0.17
      const core = Math.exp(-((lat / wide) ** 2)) * (0.35 + 0.65 * Math.min(1, lat / 0.06))
      const v = (U * core) / (1 + along * 0.42)
      // Eddies ride downstream with the jet.
      const s = t * U * 0.55 - along * 3.1
      const e = v * 0.34
      const ex = wander(s * 1.7 + side * 9, 11) * e, ey = wander(s * 1.9 + qy * 9, 12) * e, ez = wander(s * 1.3, 13) * e
      const spread = (v * 0.34 * lat) / wide, inv = lat > 1e-4 ? 1 / lat : 0
      const swirl = v * 0.2
      const rx = (side * inv * spread + qy * inv * swirl), ry = qy * inv * spread - side * inv * swirl
      vx += a.axis.x * v + a.right.x * (rx + ex) + a.axis.x * ez
      vz += a.axis.z * v + a.right.z * (rx + ex) + a.axis.z * ez
      vy += ry + ey
    }
    // Everything behind it is being drawn in, more gently and from everywhere.
    const d2 = qx * qx + qy * qy + qz * qz
    const pull = (U * 0.105 * (along < 0.05 ? 1 : 0.15)) / (0.12 + d2) / Math.sqrt(d2 + 0.01)
    const lumpy = 0.75 + 0.5 * wander(t * 1.3 + y * 1.5 + x, 14)
    vx -= qx * pull * lumpy; vy -= qy * pull * lumpy * 0.7; vz -= qz * pull * lumpy
  }
  // A closed room: what the jet throws forward comes back round the walls, slow and lumpy.
  const stir = a.power * 0.42
  vx += stir * wander(t * 0.9 + z * 1.7 + y, 21); vy += stir * 0.6 * wander(t * 0.8 + x * 1.9, 22); vz += stir * wander(t * 0.7 + x * 1.4 - y, 23)
  return out.set(vx, vy, vz)
}
