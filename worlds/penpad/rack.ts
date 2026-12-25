// Where the pens live when nobody holds them, and how they fall back into place.
import * as THREE from 'three/webgpu'
import { clamp, random } from '@core/feel'
import { PENS } from './ink/pens'
import { buildPen } from './pens3d'
import type { Shop } from './shop'

export interface Resting {
  index: number
  pen: THREE.Group
  /** At rest: the point, and which way the barrel runs. */
  tip: THREE.Vector3
  axis: THREE.Vector3
  where: 'mug' | 'tray' | 'pad'
  mug: number
  state: 'home' | 'out' | 'falling'
  /** 0..1 a finger is about to take it. */
  nudge: number
  drop: number
  fall: number
  wobble: number
}

export interface Rack {
  pens: Resting[]
  /** The pen nearest to this ray, if near enough to mean it. `slack` is metres. */
  under(ray: THREE.Ray, slack: number): Resting | null
  /** Leave a pen lying somewhere until it is picked up for the first time. */
  lay(p: Resting, tip: THREE.Vector3, axis: THREE.Vector3): void
  take(p: Resting): void
  /** Let go of it above its place. */
  letGo(p: Resting): void
  update(dt: number, hover: Resting | null): void
  /** The cups and the tray have been moved: work out again how everything leans in them. */
  settle(): void
  onLand: (p: Resting, hard: number) => void
}

const HOMES: Record<string, ['mug' | 'tray', number, number, number]> = {
  // id: which place, which one, angle round the rim, how far it leans
  'ball-blue': ['mug', 0, 0.2, 0.9], 'gel-black': ['mug', 0, 2.5, 0.95], 'felt-green': ['mug', 0, 4.3, 0.9], glitter: ['mug', 0, 5.5, 0.6],
  'felt-orange': ['mug', 1, 1.2, 0.85], 'marker-yellow': ['mug', 1, 3.5, 0.8], 'marker-pink': ['mug', 1, 5.6, 0.85], 'ball-red': ['mug', 1, 2.35, 1],
  'nib-blue': ['tray', 0, 0, 0], lead: ['tray', 1, 0, 0],
}

export function rack(scene: THREE.Scene, shop: Shop): Rack {
  const r = random('mugs')
  const up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), tw = new THREE.Quaternion()
  const home = (index: number, tip: THREE.Vector3, axis: THREE.Vector3) => {
    const spec = PENS[index], [where, which, angle, lean] = HOMES[spec.id]
    if (where === 'mug') {
      const m = shop.mugs[which]
      const inner = m.radius - spec.grip - 0.001
      w.set(Math.cos(angle), 0, Math.sin(angle))
      // foot against one side, barrel against the other
      tip.copy(m.at).addScaledVector(w, -inner * 0.72 * lean).setY(0.006 + spec.grip * 0.2)
      v.copy(m.at).addScaledVector(w, inner * lean).setY(m.rim)
      axis.subVectors(v, tip).normalize()
    } else {
      tip.set(which ? 0.013 : -0.0125, 0.0016 + spec.grip * (which ? 1 : 1.12), which ? 0.076 : 0.069)
      axis.set((which ? -0.03 : 0.035), which ? 0.0 : 0.004, -1).normalize()
      shop.tray.localToWorld(tip)
      axis.transformDirection(shop.tray.matrixWorld)
    }
  }
  shop.tray.updateMatrixWorld(true)
  const pens = PENS.map((spec, index): Resting => {
    const pen = buildPen(spec)
    scene.add(pen)
    const [where, which] = HOMES[spec.id]
    const tip = new THREE.Vector3(), axis = new THREE.Vector3()
    home(index, tip, axis)
    pen.userData.twist = r() * 6.28
    return { index, pen, tip, axis, where, mug: where === 'mug' ? which : -1, state: 'home', nudge: 0, drop: 0, fall: 0, wobble: 0 }
  })

  const homes = new Map<Resting, { tip: THREE.Vector3; axis: THREE.Vector3; where: Resting['where'] }>()
  const s: Rack = {
    pens, onLand: () => {},
    settle() {
      shop.tray.updateMatrixWorld(true)
      for (const p of pens) { const h = homes.get(p) ?? p; home(p.index, h.tip, h.axis) }
    },
    lay(p, tip, axis) {
      homes.set(p, { tip: p.tip.clone(), axis: p.axis.clone(), where: p.where })
      p.tip.copy(tip); p.axis.copy(axis).normalize(); p.where = 'pad'
    },
    take(p) {
      p.state = 'out'
      const h = homes.get(p)
      if (h) { p.tip.copy(h.tip); p.axis.copy(h.axis); p.where = h.where; homes.delete(p) }
    },
    under(ray, slack) {
      let best: Resting | null = null, least = slack
      for (const p of pens) {
        if (p.state !== 'home') continue
        const spec = PENS[p.index]
        const a = p.where === 'mug' ? 0.088 : 0.002
        v.copy(p.tip).addScaledVector(p.axis, a)
        w.copy(p.tip).addScaledVector(p.axis, spec.length)
        const d = Math.sqrt(ray.distanceSqToSegment(v, w)) - spec.grip
        if (d < least) { least = d; best = p }
      }
      return best
    },
    letGo(p) { p.state = 'falling'; p.drop = 0.085; p.fall = 0 },
    update(dt, hover) {
      for (const p of pens) {
        if (p.state === 'out') continue
        p.nudge += (Number(p === hover) - p.nudge) * (1 - Math.exp(-dt * 16))
        if (p.state === 'falling') {
          p.fall += 9.8 * dt * (p.where === 'mug' ? 0.9 : 0.6)
          p.drop -= p.fall * dt
          if (p.drop <= 0) { p.drop = 0; p.state = 'home'; p.wobble = clamp(p.fall, 0.2, 1.3); s.onLand(p, clamp(p.fall)) }
        }
        p.wobble *= Math.exp(-dt * 7)
        const lift = p.where === 'mug' ? p.nudge * 0.011 : p.nudge * 0.004
        v.copy(p.axis)
        if (p.wobble > 0.002) { const k = p.wobble * 0.05 * Math.sin(p.wobble * 60 + p.index); v.x += k; v.z -= k * 0.7; v.normalize() }
        p.pen.position.copy(p.tip).addScaledVector(p.axis, lift)
        if (p.where === 'mug') p.pen.position.addScaledVector(p.axis, p.drop)
        else p.pen.position.y += p.drop * 0.3
        p.pen.quaternion.copy(q.setFromUnitVectors(up, v)).multiply(tw.setFromAxisAngle(up, p.pen.userData.twist))
      }
    },
  }
  s.update(0, null)
  return s
}
