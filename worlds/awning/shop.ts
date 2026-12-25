import * as THREE from 'three/webgpu'
import { model, part } from '@core/assets'
import type { Stage } from '@core/stage'
import { bicycle } from './bike'
import { alike, bar, block, Kit } from './kit'
import { U } from './mood'
import { printed, signboard, weathered } from './paint'
import { lamps, P } from './place'
import { exposed } from './waves'
import { float, materialColor, materialRoughness, mix, mx_noise_float, positionWorld, smoothstep, vec3 } from './tsl'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const STACK = { x: -0.84, z: -0.28 }

/** Plastic and tin left outside go glossy where the rain can reach them. */
export function rained(root: THREE.Object3D, amount = 1) {
  const seen = new Set<THREE.Material>()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const swap = (m: any) => {
      const c = m.clone()
      const p = positionWorld
      const wet = U.wet.mul(exposed(p.x, p.z)).mul(amount)
      const beads = smoothstep(0.15, 0.5, mx_noise_float(p.mul(60)))
      c.colorNode = materialColor.mul(mix(vec3(1), vec3(0.62), wet))
      c.roughnessNode = mix(materialRoughness, float(0.08).add(beads.mul(0.25)), wet)
      seen.add(c)
      return c
    }
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material)
  })
  return root
}

/** What the shopkeeper left out, on your side of the water. */
export async function shop(st: Stage) {
  const group = new THREE.Group()
  const [shutter, chairA, chairB, chairC, crate, crate2, lamp, plant, box, crateA, crateB, crateC] = await Promise.all([
    part('rollershutter_door', 'rollershutter_door'), model('plastic_monobloc_chair_01'), model('plastic_monobloc_chair_01'), model('plastic_monobloc_chair_01'),
    model('plastic_crate_02'), model('plastic_crate_01'), model('industrial_wall_lamp', { shadows: false }), model('potted_plant_02'), model('cardboard_box_01'),
    model('plastic_crate_02'), model('plastic_crate_01'), model('plastic_crate_02'),
  ])
  const put = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; group.add(alike(o)); return o }
  // the shutter does not quite close: a hand's width at the bottom, which is where the cat went
  put(shutter, -0.42, P.walkY + 0.09, P.wallZ + 0.16, Math.PI).scale.set(2.78 / 1.08, 0.94, 1)
  put(rained(chairA), -1.1, P.walkY, -1.02, 0.55)
  put(rained(chairB), -1.62, P.walkY, 0.72, 2.75)
  // crates left by the edge, the top one upside down: as high as a counter, and dry
  put(crateA, STACK.x, P.walkY, STACK.z, 0.5); put(crateB, STACK.x + 0.012, P.walkY + 0.255, STACK.z - 0.008, 0.62)
  put(crateC, STACK.x, P.walkY + 0.51 + 0.26, STACK.z, 0.42).rotation.z = Math.PI
  put(rained(chairC), 1.66, P.walkY, 0.82, -2.7)
  put(crate, 1.05, P.walkY, 1.02, 0.12); put(crate2, 1.0, P.walkY + 0.255, 1.0, 0.35)
  put(box, -2.45, P.walkY, 0.95, 0.4)
  // years of sun and road took the orange out of them
  for (const c of [crateA, crateB, crateC]) c.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { const m = (mesh.material as THREE.MeshStandardMaterial).clone(); m.color.multiply(new THREE.Color(0.34, 0.5, 0.62)); mesh.material = m } })
  put(plant, 2.02, P.walkY, 0.25, 1.1)
  put(lamp, lamps[5].at.x, lamps[5].at.y - 0.2, P.wallZ - 0.1, Math.PI)
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), (() => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = vec3(1, 0.62, 0.3).mul(7); return m })())
  bulb.position.set(lamps[5].at.x, lamps[5].at.y + 0.03, P.wallZ - 0.13)
  group.add(bulb)

  // the bicycle nobody moved in time
  const bike = bicycle()
  bike.position.set(1.42, P.walkY, -1.12)
  bike.rotation.set(0.09, 0.2, 0)
  group.add(bike)

  const kit = new Kit()
  const tin = weathered(new THREE.MeshPhysicalNodeMaterial({ color: '#4a4f49', roughness: 0.6, metalness: 0.4 }), { dry: true })
  const boardM = printed(signboard('FRUTAS E CAFÉ', { w: 3.2, h: 0.42, ground: '#5a231b', ink: '#e4cfa0', font: 'Georgia, "Times New Roman", serif' }), 0.55)
  kit.add(boardM, new THREE.PlaneGeometry(3.2, 0.42), -0.4, 2.72, P.wallZ - 0.055, Math.PI)
  kit.add(tin, block(3.28, 0.5, 0.05, 0.01), -0.4, 2.72, P.wallZ - 0.028)
  // a note taped to the shutter, a hose bib, a conduit
  const note = printed(signboard('back at 7', { w: 0.24, h: 0.17, ground: '#d8d2bf', ink: '#26334d', font: '"Bradley Hand", "Segoe Script", "Comic Sans MS", cursive', wear: 0.1 }), 0.9)
  kit.add(note, new THREE.PlaneGeometry(0.24, 0.17), -0.7, 1.52, P.wallZ + 0.065, Math.PI, 0, 0.04)
  kit.add(tin, bar(V(1.86, 0.2, P.wallZ - 0.03), V(1.86, 2.55, P.wallZ - 0.03), 0.012)); kit.add(tin, bar(V(1.86, 2.55, P.wallZ - 0.03), V(1.0, 2.62, P.wallZ - 0.03), 0.012))
  kit.add(tin, block(0.11, 0.16, 0.07, 0.01), 1.86, 1.42, P.wallZ - 0.05)
  group.add(kit.build())
  st.scene.add(group)
  group.updateMatrixWorld(true)
  const seat = new THREE.Raycaster(V(STACK.x, 1.6, STACK.z), V(0, -1, 0)).intersectObjects([crateA, crateB, crateC], true)[0]?.point ?? V(STACK.x, 0.92, STACK.z)
  return { group, bike, seat }
}
