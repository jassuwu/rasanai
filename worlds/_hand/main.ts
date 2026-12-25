// Private bench for @core/hand. Move the mouse to drive it; tools/hand/shot.ts drives it headless.
import * as THREE from 'three/webgpu'
import { hand, type Hand, type HandOptions } from '@core/hand'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

const renderer = new THREE.WebGPURenderer({ antialias: true })
await renderer.init()
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.AgXToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.01, 10)
const pmrem = new THREE.PMREMGenerator(renderer)
const env = pmrem.fromScene(new RoomEnvironment(), 0.03).texture

const key = new THREE.DirectionalLight('#fff', 3), fill = new THREE.DirectionalLight('#fff', 0), rim = new THREE.DirectionalLight('#fff', 0)
key.castShadow = true
key.shadow.mapSize.set(2048, 2048)
Object.assign(key.shadow.camera, { left: -0.22, right: 0.22, top: 0.22, bottom: -0.22, near: 0.1, far: 2 })
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.0006; key.shadow.radius = 3
scene.add(key, key.target, fill, rim)
const table = new THREE.Mesh(new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2), new THREE.MeshPhysicalNodeMaterial({ color: '#6d6257', roughness: 0.75 }))
table.receiveShadow = true; table.visible = false
scene.add(table)
const target = new THREE.Vector3(0, 0, -0.08)

type Light = 'studio' | 'raking' | 'window' | 'back' | 'night' | 'flat' | 'clay'
const LIGHTS: Record<Light, () => void> = {
  studio() { light(key, '#fff1e2', 3.2, [-0.5, 0.75, 0.45]); light(rim, '#cfe0ff', 1.4, [0.7, 0.3, -0.7]); envLevel(0.5); bg('#2a2826') },
  raking() { light(key, '#ffe2bd', 4.2, [-0.95, 0.16, -0.1]); light(rim, '#fff', 0, [1, 1, 1]); envLevel(0.13); bg('#141210') },
  window() { light(key, '#e4eeff', 3.4, [-0.7, 0.5, -0.5]); light(rim, '#fff', 0, [1, 1, 1]); envLevel(0.35); bg('#3a3d40') },
  back() { light(key, '#fff0d8', 7, [0.12, -0.5, -0.9]); light(rim, '#fff', 0, [1, 1, 1]); envLevel(0.12); bg('#1a1614') },
  night() { light(key, '#ffb061', 2.4, [0.35, 0.25, -0.5]); light(rim, '#4a69a8', 0.7, [-0.7, 0.5, 0.3]); envLevel(0.03); bg('#07080b') },
  flat() { light(key, '#fff', 0.6, [0, 1, 0.3]); light(rim, '#fff', 0, [1, 1, 1]); envLevel(1.1); bg('#8a8a8a') },
  clay() { light(key, '#fff', 3.4, [-0.8, 0.45, 0.2]); light(rim, '#fff', 0.5, [0.7, 0.2, -0.7]); envLevel(0.25); bg('#333') },
}
function light(l: THREE.DirectionalLight, c: string, i: number, p: number[]) { l.color.set(c); l.intensity = i; l.position.set(p[0], p[1], p[2]).add(target); l.target.position.copy(target); l.target.updateMatrixWorld() }
function envLevel(i: number) { scene.environment = env; scene.environmentIntensity = i }
function bg(c: string) { scene.background = new THREE.Color(c) }

let h: Hand | null = null
let clay: THREE.Material | null = null
interface Shot extends HandOptions {
  light?: Light; flip?: number; yaw?: number; tilt?: number; cam?: number[]; look?: number[]; fov?: number; clay?: boolean; debug?: 'capsules' | 'patch'; flipLight?: boolean
  skinUniforms?: Record<string, number>; table?: boolean; steps?: number; reach?: { at: number[]; n?: number[]; tip?: any; pitch?: number; press?: number }; elbow?: number[]; hide?: string; hold?: 'match' | 'pen' | 'rod'
}
let current = ''
const debug = new THREE.Group(); scene.add(debug)

/** Set up a still exactly, with no time dependence, and draw it. */
async function shot(s: Shot) {
  const k = `${s.side}-${s.skin}-${s.sleeve}`
  if (!h || k !== current) { h?.dispose(); h = await hand(s); scene.add(h.root); current = k }
  LIGHTS[s.light ?? 'studio']()
  h.life = 0; h.release()
  h.root.position.set(0, s.table ? 0.1 : 0, 0)
  // flip rolls the hand about its own length, 180 shows the palm to a camera above
  h.root.rotation.set((s.tilt ?? 0) * Math.PI / 180, (s.yaw ?? 0) * Math.PI / 180, (s.flip ?? 0) * Math.PI / 180, 'YXZ')
  h.elbow = s.elbow ? new THREE.Vector3(...s.elbow) : null
  h.pose(s.pose ?? 'rest', 0)
  if (s.reach) h.reach(new THREE.Vector3(...s.reach.at), new THREE.Vector3(...(s.reach.n ?? [0, 1, 0])), s.reach)
  h.snap()
  for (let i = 0; i < (s.steps ?? 0); i++) h.update(1 / 60)
  for (const [n, v] of Object.entries({ wetness: 0, dusting: 0, goosebumps: 0, hair: 0, flush: 0, glow: 1, ...s.skinUniforms })) (h.skin as any)[n].value = v
  table.visible = !!s.table
  h.mesh.material = s.clay ? (h.mesh.material as any[]).map(() => (clay ??= new THREE.MeshPhysicalNodeMaterial({ color: '#b9aea5', roughness: 0.55 }))) : [h.material, h.nails]
  debug.clear()
  if (s.debug === 'capsules') for (const c of h.capsules()) {
    const l = c.a.distanceTo(c.b), m = new THREE.Mesh(new THREE.CapsuleGeometry(c.r, l), new THREE.MeshBasicNodeMaterial({ color: '#4af', wireframe: true }))
    m.position.copy(c.a).lerp(c.b, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.b.clone().sub(c.a).normalize()); debug.add(m)
  }
  if (s.hold) {
    const [r, l, at, c] = ({ match: [0.0011, 0.045, -0.014, '#d8b98a'], pen: [0.0042, 0.14, 0.03, '#23314a'], rod: [0.0115, 0.2, 0, '#4b4038'] } as const)[s.hold]
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 24).rotateX(Math.PI / 2).translate(0, 0, at), new THREE.MeshPhysicalNodeMaterial({ color: c, roughness: 0.4 })); m.castShadow = m.receiveShadow = true
    h.root.updateMatrixWorld(true); h.held.matrixWorld.decompose(m.position, m.quaternion, m.scale); debug.add(m)
  }
  if (s.debug === 'patch') {
    const p = h.palmPatch(), g = p.geometry.clone(), a = g.attributes.position.array as Float32Array
    p.follow(a, g.attributes.normal.array as Float32Array, 'world')
    debug.add(new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ color: '#fe6', wireframe: true })))
  }
  camera.fov = s.fov ?? 34; camera.aspect = innerWidth / innerHeight
  camera.position.fromArray(s.cam ?? [0, 0.42, 0.06]); camera.up.set(0, 1, 0)
  if (Math.abs(camera.position.x) + Math.abs(camera.position.z + 0.07) < 0.2) camera.up.set(0, 0, -1)
  camera.lookAt(new THREE.Vector3(...(s.look ?? [0, 0, -0.07]))); camera.updateProjectionMatrix()
  for (let i = 0; i < 3; i++) { renderer.render(scene, camera); await new Promise(requestAnimationFrame) }
  return true
}
Object.assign(window, { shot, THREE, bench: { scene, camera, renderer, get hand() { return h } } })

if (!new URLSearchParams(location.search).has('still')) {
  await shot({ light: 'raking', table: true, pose: 'open' })
  h!.life = 1
  const ray = new THREE.Raycaster(), m = new THREE.Vector2(), hit = new THREE.Vector3(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  camera.position.set(0, 0.42, 0.34); camera.up.set(0, 1, 0); camera.lookAt(0, 0, -0.04)
  h!.elbow = new THREE.Vector3(0.2, 0.12, 0.42)
  h!.pose('point')
  const up = new THREE.Vector3(0, 1, 0)
  window.addEventListener('pointermove', (e: PointerEvent) => { m.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2) })
  let last = performance.now()
  renderer.setAnimationLoop((t) => {
    ray.setFromCamera(m, camera); if (ray.ray.intersectPlane(plane, hit)) h!.reach(hit, up)
    h!.update((t - last) / 1000); last = t
    renderer.render(scene, camera)
  })
}
document.documentElement.dataset.ready = '1'
