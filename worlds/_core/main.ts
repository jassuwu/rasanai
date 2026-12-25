import * as THREE from 'three/webgpu'
import { color } from 'three/tsl'
import { model, surface, hdri } from '@core/assets'
import { audio } from '@core/audio'
import { head } from '@core/camera'
import { pointer } from '@core/pointer'
import { stage } from '@core/stage'
import { title } from '@core/title'

const st = await stage({ slug: '_core', fov: 38, dof: true, reflections: { distance: 3 }, look: { exposure: 1.1, focus: 2.6, focusRange: 2 } })
const p = pointer(st)
const h = head(st, p, { eye: new THREE.Vector3(0.6, 1.15, 2.7), target: new THREE.Vector3(-0.15, 0.62, 0) })
const { scene } = st

const [tv, cabinet, lamp, wood, wall, env] = await Promise.all([
  model('Television_01'), model('ClassicConsole_01'), model('desk_lamp_arm_01'),
  surface('wood_floor_worn', { repeat: 3 }).catch(() => new THREE.MeshPhysicalNodeMaterial({ color: '#5a3c28', roughness: 0.35 })),
  surface('floral_jacquard', { repeat: 2 }).catch(() => new THREE.MeshPhysicalNodeMaterial({ color: '#b9a88c', roughness: 0.9 })),
  hdri('studio_small_08'),
])
scene.environment = env
scene.environmentIntensity = 0.02
const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), wood)
floor.rotation.x = -Math.PI / 2
const back = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), wall)
back.position.set(0, 1.5, -0.45)
const side = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), wall)
side.position.set(-1.7, 1.5, 0)
side.rotation.y = Math.PI / 2
for (const m of [floor, back, side]) { m.receiveShadow = true; scene.add(m) }
const top = new THREE.Box3().setFromObject(cabinet).max.y
tv.position.y = top
lamp.position.set(-0.75, top, 0)
scene.add(cabinet, tv, lamp)
const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 24, 16), new THREE.MeshBasicNodeMaterial())
;(bulb.material as any).colorNode = color('#ffb469').mul(14)
bulb.position.set(-0.6, top + 0.42, 0.12)
const light = new THREE.SpotLight('#ffb469', 14, 6, 1.1, 0.8, 2)
light.position.copy(bulb.position)
light.target.position.set(-0.5, 0, 0.4)
light.castShadow = true
light.shadow.mapSize.set(2048, 2048)
light.shadow.bias = -0.0004
light.shadow.radius = 5
const moon = new THREE.DirectionalLight('#7f9dff', 0.5)
moon.position.set(3, 3, 2)
moon.castShadow = true
scene.add(bulb, light, light.target, moon)

const t = title(st, { name: 'the engine room', line: 'only a test. move around.', enter: 'look' })
await st.ready()
await t.begun
audio.hiss({ kind: 'brown', gain: 0.1 })
void h
