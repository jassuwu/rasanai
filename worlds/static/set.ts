import * as THREE from 'three/webgpu'
import type { Baked } from './scan'

/** The set itself, in three pieces so that its two knobs can turn. The glass is ours. */
export interface TV {
  root: THREE.Group
  /** Channel, above. Turns with `angle` in radians, clockwise from the front is positive. */
  channel: Knob
  /** Volume, below, and a switch at the bottom of its travel. */
  volume: Knob
}
export interface Knob { group: THREE.Group; centre: THREE.Vector3; radius: number; set(angle: number): void }

export function television(b: Baked): TV {
  const root = new THREE.Group()
  const piece = (name: string) => { const m = new THREE.Mesh(b.lumps[name], b.scan.tv); m.castShadow = m.receiveShadow = true; m.name = name; return m }
  root.add(piece('tv'))
  const knob = (name: 'channel' | 'volume'): Knob => {
    const group = new THREE.Group()
    group.position.fromArray(b.knobs[name])
    group.add(piece(name))
    root.add(group)
    return { group, centre: group.position.clone(), radius: 0.036, set(a) { group.rotation.z = -a } }
  }
  return { root, channel: knob('channel'), volume: knob('volume') }
}
