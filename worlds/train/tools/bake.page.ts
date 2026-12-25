// Poses people from @core/people, freezes them, and hands the triangles to bake.ts.
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { people, person, type PersonId } from '@core/people'

export const POSES = ['ahead', 'sleepLeft', 'sleepRight', 'phone', 'outLeft', 'outRight', 'stand', 'standB'] as const
const CELL = 256

async function pictures(id: string) {
  const file = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`/lib/people/${id}.light.glb`)
  const out: Record<string, any> = {}
  file.scene.traverse((o: any) => { if (o.isMesh && o.material.map) out[o.name.replace('part_', '')] = o.material.map.image })
  return out
}

;(window as any).bake = async (ids: string[], plan: [string, string][]) => {
  const cols = 4, rows = Math.ceil(ids.length / cols)
  const c = document.createElement('canvas')
  c.width = cols * CELL * 2; c.height = rows * CELL * 2
  const g = c.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  const slot: Record<string, [number, number]> = { body: [0, 0], head: [1, 0], hair: [0, 1], glasses: [1, 1] }
  for (const [i, id] of ids.entries()) {
    const pics = await pictures(id)
    for (const [name, [sx, sy]] of Object.entries(slot)) if (pics[name]) g.drawImage(pics[name], ((i % cols) * 2 + sx) * CELL, (Math.floor(i / cols) * 2 + sy) * CELL, CELL, CELL)
  }
  const riders: unknown[] = []
  for (const [id, pose] of plan) {
    const p = await person(id as PersonId, { light: true, seed: riders.length * 7 + 1 })
    p.root.updateMatrixWorld(true)
    const standing = pose.startsWith('stand')
    if (standing) p.play(pose === 'stand' ? 'phone' : 'waiting', { fade: 0, at: 2 })
    else { p.play('sitRelaxed', { fade: 0, at: 1 + riders.length * 0.7 }); if (pose !== 'ahead') p.pose('seated', 1) }
    if (pose === 'sleepLeft') p.pose('asleepLeft', 1)
    if (pose === 'sleepRight') p.pose('asleepRight', 1)
    if (pose === 'phone') { p.pose('headDown', 1); p.reach('R', new THREE.Vector3(-0.06, 0.98, 0.36)); p.reach('L', new THREE.Vector3(0.07, 0.94, 0.34)) }
    if (pose === 'outLeft') p.lookAt(new THREE.Vector3(6, 0.9, 3))
    if (pose === 'outRight') p.lookAt(new THREE.Vector3(-6, 0.9, 3))
    for (let i = 0; i < 150; i++) p.update(1 / 60)
    p.root.updateMatrixWorld(true)
    const who = ids.indexOf(id)
    const pos: number[] = [], uv: number[] = [], idx: number[] = []
    const v = new THREE.Vector3()
    for (const [name, m] of Object.entries(p.parts)) {
      if (!m || !(name in slot)) continue
      const base = pos.length / 3
      const n = m.geometry.attributes.position.count
      const [sx, sy] = slot[name]
      for (let i = 0; i < n; i++) {
        m.getVertexPosition(i, v)
        pos.push(v.x, v.y, v.z)
        const U = m.geometry.attributes.uv.getX(i), V = m.geometry.attributes.uv.getY(i)
        const wrap = (x: number) => Math.min(0.998, Math.max(0.002, x - Math.floor(x)))
        uv.push((((who % cols) * 2 + sx) + wrap(U)) / (cols * 2), ((Math.floor(who / cols) * 2 + sy) + wrap(V)) / (rows * 2))
      }
      const index = m.geometry.index!
      for (let i = 0; i < index.count; i += 3) {
        const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
        // Below the sill nobody sees anything.
        if (Math.max(...t.map((k) => pos[(base + k) * 3 + 1])) < 0.66) continue
        idx.push(base + t[0], base + t[1], base + t[2])
      }
    }
    riders.push({ id, pose, sex: people[id as PersonId].sex, pos, uv, idx })
  }
  return { atlas: c.toDataURL('image/webp', 0.86), riders }
}
