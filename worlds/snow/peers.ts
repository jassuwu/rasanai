// The other people who are out here right now, each walking to where they really are.
import * as THREE from 'three/webgpu'
import { clamp } from '@core/feel'
import type { Stage } from '@core/stage'
import { COATS, figure, type Figure } from './body.ts'
import { gait, type Foot, type Gait } from './gait.ts'
import type { Light } from './light.ts'
import type { Sound } from './sound.ts'
import type { Trail } from './trail.ts'

const MOST = 14

/** Strangers send these. */
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export function peers(st: Stage, li: Light, tl: Trail, so: Sound) {
  const here = new Map<string, { g: Gait; f: Figure | null; gone: number }>()
  const spot = { x: 0, y: 0, z: 0 }
  const heard = { touch() {}, crack(f: Foot) { spot.x = f.at.x; spot.y = f.at.y; spot.z = f.at.z; so.stride(spot) }, press() {}, leave() {} }
  const who = tl.room.peers
  tl.room.on('leave', (p) => { const x = here.get(p.id); x?.f?.dispose(); here.delete(p.id) })
  return {
    get count() { return here.size },
    update(dt: number, t: number, me: THREE.Vector3) {
      for (const p of who.values()) {
        const s = p.state
        if (typeof s?.x !== 'number' || typeof s.z !== 'number' || !Number.isFinite(s.x + s.z) || Math.hypot(s.x, s.z) > 120) continue
        let w = here.get(p.id)
        if (!w) {
          if (here.size >= MOST) continue
          const n = { g: gait({ x: s.x, z: s.z, yaw: num(s.y) }, heard), f: null as Figure | null, gone: 0 }
          w = n
          here.set(p.id, n)
          void figure(li, { coat: COATS[Math.abs(Math.round(num(s.c))) % COATS.length] }).then((f) => { if (here.get(p.id) === n) { n.f = f; st.scene.add(f.root) } else f.dispose() })
        }
        const { g } = w, dx = s.x - g.body.x, dz = s.z - g.body.y, d = Math.hypot(dx, dz)
        if (d > 9) g.put(s.x, s.z, num(s.y))
        const far = d > 0.42
        g.step(dt, far ? clamp(0.45 + (d - 0.4) * 0.8, 0.4, 1.35) : 0, far ? Math.atan2(-dx, -dz) : num(s.y))
        if (!w.f) continue
        const low = s.m === 1 ? 0.5 : s.m === 2 ? 0.78 : 0, lean = s.m === 1 ? 0.8 : s.m === 2 ? -1.45 : 0.05
        w.f.update({ feet: g.feet, x: g.body.x, z: g.body.y, hips: g.hips - low, yaw: g.yaw, lean, swing: g.phase * Math.PI + (g.steps % 2) * Math.PI, t: t + here.size }, dt)
        w.f.root.visible = Math.hypot(me.x - g.body.x, me.z - g.body.y) > 0.5
      }
    },
  }
}
