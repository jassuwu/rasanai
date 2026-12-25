// Private bench for @core/people. tools/people/shot.ts drives it through window.__people.
import * as THREE from 'three/webgpu'
import { stage } from '@core/stage'
import { float } from 'three/tsl'
import { people, person, type ClipName, type FaceShape, type Person, type PersonId, type PoseName } from '@core/people'

export interface Who {
  id: PersonId; at?: [number, number, number]; turn?: number; clip?: ClipName; from?: number; poses?: Partial<Record<PoseName, number>>
  face?: Partial<Record<FaceShape, number>>; light?: boolean; look?: [number, number, number] | 'camera'; seed?: number
}
export interface View { who: Who[]; cam: [number, number, number]; to: [number, number, number]; fov?: number; light?: Light; run?: number; frames?: number; floor?: boolean; /** camera and target are offsets from the first person's eyes */ track?: boolean; box?: [number, number, number, number]; /** a thing for hands to hold: kind, place, size, tilt in degrees */ prop?: ['wheel' | 'bar', [number, number, number], number, number]; /** shading terms to leave out, for hunting faults */ off?: string[] }

const s = await stage({ slug: '_people', fov: 30, gi: new URLSearchParams(location.search).has('nogi') ? false : { intensity: 4, radius: 2 }, look: { fade: 0, grain: 0, vignette: 0, bloom: 0.1 } })
const { scene, camera } = s
const room = new THREE.Group()
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#77706a', roughness: 0.9 }))
floor.receiveShadow = true
const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 12), new THREE.MeshStandardNodeMaterial({ color: '#8d8880', roughness: 0.95 }))
wall.position.set(0, 6, -3); wall.receiveShadow = true
const seat = new THREE.Mesh(new THREE.BoxGeometry(6, 0.46, 0.46), new THREE.MeshStandardNodeMaterial({ color: '#4b5358', roughness: 0.8 }))
seat.position.set(0, 0.23, -0.06); seat.receiveShadow = seat.castShadow = true
room.add(floor, wall, seat)
scene.add(room)

const LIGHTS = {
  studio: { hemi: ['#e8eefc', '#8a7a6a', 0.9], keys: [['#fff0e0', 3.2, [-1.6, 2.6, 2.4], true], ['#cfe0ff', 1.6, [2.2, 2.2, -1.8], false]], wall: '#8d8880' },
  window: { hemi: ['#dfe8ff', '#6a6058', 0.55], keys: [['#eaf1ff', 4.2, [-3, 1.9, 0.6], true]], wall: '#6d6a66' },
  lift: { hemi: ['#fff6e8', '#5a5650', 0.7], keys: [['#fff2dc', 2.2, [0.2, 3.2, 0.6], true]], wall: '#777' },
  car: { hemi: ['#33456e', '#0a0a10', 0.35], keys: [['#ff9d47', 2.4, [-1.8, 1.9, -1.2], true], ['#7fb8ff', 0.7, [0.4, 0.9, 1.2], false]], wall: '#0b0d12' },
  party: { hemi: ['#2a1e3c', '#0c0810', 0.5], keys: [['#ff4a7a', 4, [2.4, 2.4, -1.6], true], ['#4a7aff', 3, [-2.4, 2.2, -1.2], false], ['#ffb470', 0.9, [0.4, 2.4, 2.2], false]], wall: '#14101c' },
  rain: { hemi: ['#b4c2d0', '#3e4246', 1.5], keys: [['#ffd7a0', 0.8, [1.2, 2.6, 0.8], true]], wall: '#5a6066' },
  sheet: { hemi: ['#eef2ff', '#a89888', 1.35], keys: [['#fff0e0', 4.7, [-1.7, 2.4, 2.6], true], ['#d6e4ff', 2.6, [2.4, 2.4, -1.6], false]], wall: '#c9c4bb' },
  front: { hemi: ['#ffffff', '#b0a8a0', 1.6], keys: [['#ffffff', 1.4, [0.3, 2, 3], true]], wall: '#a8a49c' },
} as const
export type Light = keyof typeof LIGHTS
const lamps = new THREE.Group()
scene.add(lamps)
function light(name: Light) {
  lamps.clear()
  const L = LIGHTS[name]
  lamps.add(new THREE.HemisphereLight(L.hemi[0], L.hemi[1], L.hemi[2] as number))
  for (const [c, i, p, cast] of L.keys as unknown as [string, number, number[], boolean][]) {
    const k = new THREE.DirectionalLight(c, i)
    k.position.set(p[0], p[1], p[2]).multiplyScalar(2)
    k.position.y += 1
    k.target.position.set(0, 1, 0)
    k.castShadow = cast
    if (cast) { k.shadow.mapSize.set(2048, 2048); Object.assign(k.shadow.camera, { left: -wide, right: wide, top: 2, bottom: -2, near: 0.5, far: 16 }); k.shadow.bias = -0.0004; k.shadow.normalBias = 0.022; k.shadow.radius = 3 }
    lamps.add(k, k.target)
  }
  ;(wall.material as any).color.set(L.wall)
}
let wide = 2
const props = new THREE.Group()
scene.add(props)

let cast: { p: Person; w: Who }[] = []
const eye = new THREE.Vector3()
async function show(v: View) {
  for (const c of cast) c.p.dispose()
  cast = []
  const t0 = performance.now()
  const all = await Promise.all(v.who.map((w, i) => person(w.id, { light: w.light, seed: w.seed ?? i + 3 })))
  wide = Math.max(1.4, ...v.who.map((w) => Math.abs(w.at?.[0] ?? 0) + 1))
  light(v.light ?? 'studio')
  camera.position.set(...v.cam); camera.fov = v.fov ?? 30; camera.lookAt(...v.to); camera.updateProjectionMatrix(); camera.updateMatrixWorld()
  eye.set(...v.cam)
  seat.visible = !!v.box
  floor.visible = v.floor !== false
  props.clear()
  if (v.prop) {
    const [kind, at, size, tilt] = v.prop
    const m = new THREE.Mesh(kind === 'wheel' ? new THREE.TorusGeometry(size, 0.014, 12, 64) : new THREE.CylinderGeometry(0.014, 0.014, size, 16).rotateZ(Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#c9c4b8', roughness: 0.5 }))
    m.position.set(...at); m.rotation.x = (tilt * Math.PI) / 180; m.castShadow = true
    props.add(m)
  }
  all.forEach((p, i) => {
    const w = v.who[i]
    p.root.position.set(...(w.at ?? [0, 0, 0]))
    p.root.rotation.y = ((w.turn ?? 0) * Math.PI) / 180
    if (w.clip) p.play(w.clip, { fade: 0, at: w.from })
    for (const k in w.poses) p.pose(k as PoseName, w.poses[k as PoseName])
    if (w.face) p.face(w.face)
    if (w.look) p.lookAt(w.look === 'camera' ? eye : new THREE.Vector3(...w.look))
    scene.add(p.root)
    cast.push({ p, w })
  })
  if (v.off) for (const c of cast) for (const m of Object.values(c.p.parts)) { const mat = (m as any).material; if (mat.parts) for (const k of v.off) if (k === 'ao') mat.parts.ao = float(1); else delete mat.parts[k]; mat.needsUpdate = true }
  const t1 = performance.now()
  await run(v.run ?? 1.5)
  if (v.track) {
    const p = cast[0].p
    p.root.updateWorldMatrix(true, true)
    const head = p.bone('head').getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.09, 0.07).applyQuaternion(p.root.getWorldQuaternion(new THREE.Quaternion())))
    camera.position.set(...v.cam).add(head); camera.lookAt(head.add(new THREE.Vector3(...v.to))); camera.updateMatrixWorld(); eye.copy(camera.position)
    if (v.who[0].look) await run(1)
  }
  if (v.prop && v.prop[1][1] < 0) {
    // y below zero: between the hands
    const p = cast[0].p, mid = (b: 'L' | 'R') => { p.root.updateWorldMatrix(true, true); const w = new THREE.Vector3(); for (const n of ['middle1', 'middle3', 'index1', 'index3'] as const) w.add(p.bone(`${n}${b}`).getWorldPosition(new THREE.Vector3())); return w.multiplyScalar(0.25) }
    const L = mid('L'), R = mid('R')
    props.children[0].position.copy(v.prop[0] === 'bar' ? R : L.clone().add(R).multiplyScalar(0.5))
    console.info(`people: grips L ${L.toArray().map((x) => x.toFixed(3))} R ${R.toArray().map((x) => x.toFixed(3))}`)
  }
  const t2 = performance.now()
  if (v.frames !== 0) await frames(v.frames ?? 40)
  console.info(`people: load ${Math.round(t1 - t0)}, run ${Math.round(t2 - t1)}, draw ${Math.round(performance.now() - t2)} ms`)
  return Math.round(performance.now() - t0)
}
let live = false
async function run(seconds: number) { for (let i = 0; i < seconds * 60; i++) for (const c of cast) c.p.update(1 / 60) }
const frames = (n: number) => new Promise<void>((ok) => { let k = 0; const off = s.tick(() => { if (++k >= n) { off(); ok() } }, 999) })
s.tick((dt) => { if (live) for (const c of cast) c.p.update(dt) })

;(window as any).__people = { show, run, frames, people, play: (on: boolean) => { live = on }, cast: () => cast.map((c) => c.p), THREE, scene, camera, s, floor, wall }
const ids = Object.keys(people) as PersonId[]
if (!new URLSearchParams(location.search).has('bare')) {
  await show({ who: ids.map((id, i) => ({ id, at: [((i % 8) - 3.5) * 0.7, 0, -Math.floor(i / 8) * 1.1], look: 'camera' as const })), cam: [0, 1.7, 7.5], to: [0, 0.95, -1], run: 0.2, frames: 0 })
  live = true
}
await s.ready()
s.look({ fade: 0 })
console.info(`people: stage ready at ${Math.round(performance.now())} ms`)
