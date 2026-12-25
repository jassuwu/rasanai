import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { diffuseColor, vec3 } from 'three/tsl'
import { random, smooth } from '@core/feel'
import { person } from '@core/people'
import { edgelight, light, own } from './place.ts'

/** Metres: wheel, saddle, and the middle of the pedals ahead of and below it. */
const WHEEL = 0.335, SADDLE = 0.93, CRANK = 0.165, HUB = { y: 0.3, z: 0.17 }
/** Seated people have their hips this far over the floor they sit above. */
const SEAT = 0.46

/** The milk, on its way round before the town is up: a black roadster, two cans, and a lamp that needs no battery. */
export async function cyclist(ground: number) {
  const root = new THREE.Group(), rnd = random('milk')
  const man = await person('ravi', { light: true, seed: 31 })
  const tube = (a: number[], b: number[], r: number) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p); return new THREE.CylinderGeometry(r, r, d.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2) }
  const rear = [0, WHEEL, -0.36], front = [0, WHEEL, 0.74], hub = [0, HUB.y, HUB.z], seat = [0, SADDLE - 0.09, -0.03], neck = [0, 0.93, 0.5]
  const frame = mergeGeometries([
    tube(hub, seat, 0.016), tube(hub, [0, 0.78, 0.53], 0.017), tube(seat, neck, 0.016), tube(rear, seat, 0.011), tube(rear, hub, 0.012), tube(neck, front, 0.015), tube([0, 0.93, 0.5], [0, 1.03, 0.47], 0.014),
    tube([-0.24, 1.06, 0.42], [0.24, 1.06, 0.42], 0.012), tube([0.24, 1.06, 0.42], [0.27, 1.02, 0.24], 0.014), tube([-0.24, 1.06, 0.42], [-0.27, 1.02, 0.24], 0.014), tube([-0.11, SADDLE - 0.05, -0.06], [0.11, SADDLE - 0.05, -0.06], 0.03), tube([0, 0.72, -0.62], [0, 0.72, -0.1], 0.014), tube([-0.24, 0.7, -0.38], [0.24, 0.7, -0.38], 0.012), new THREE.SphereGeometry(0.05, 10, 8).translate(0, 0.86, 0.6),
  ].map((g) => (g.index ? g.toNonIndexed() : g)))!
  const cans = mergeGeometries([-1, 1].flatMap((s) => [new THREE.CylinderGeometry(0.135, 0.15, 0.36, 18).translate(s * 0.25, 0.5, -0.38), new THREE.CylinderGeometry(0.075, 0.135, 0.09, 18).translate(s * 0.25, 0.72, -0.38), new THREE.CylinderGeometry(0.085, 0.085, 0.05, 18).translate(s * 0.25, 0.79, -0.38)]))!
  const wheel = mergeGeometries([new THREE.TorusGeometry(WHEEL - 0.02, 0.019, 6, 36), ...Array.from({ length: 8 }, (_, i) => new THREE.CylinderGeometry(0.0022, 0.0022, (WHEEL - 0.03) * 2, 4).rotateZ((i / 8) * Math.PI))].map((g) => g.toNonIndexed()))!.rotateY(Math.PI / 2)
  const iron = new THREE.MeshStandardNodeMaterial({ color: '#17181c', roughness: 0.4 }), tin = new THREE.MeshStandardNodeMaterial({ color: '#9aa0a6', roughness: 0.42, metalness: 0.6 })
  for (const m of [iron, tin]) m.emissiveNode = edgelight((diffuseColor as any).rgb.add(0.05), own(2.2))
  for (const part of ['body', 'head', 'hair'] as const) { const m = man.parts[part]?.material as THREE.MeshPhysicalNodeMaterial | undefined; if (m) m.emissiveNode = edgelight((diffuseColor as any).rgb, own(2)) }
  const wheels = [rear, front].map((p) => { const w = new THREE.Mesh(wheel, iron); w.position.set(p[0], p[1], p[2]); return w })
  const lampM = new THREE.MeshBasicNodeMaterial(); lampM.colorNode = (vec3 as any)(20, 14, 7)
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8).translate(0, 0.86, 0.645), lampM)
  const back = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6).translate(0, 0.68, -0.68), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(5, 0.25, 0.1) }))
  root.add(new THREE.Mesh(frame, iron), new THREE.Mesh(cans, tin), ...wheels, lamp, back, man.root)
  man.root.position.set(0, SADDLE - SEAT, -0.1)
  man.play('sitBreathe', { at: 1 })
  man.root.traverse((o) => { o.castShadow = false; (o as any).frustumCulled = false })
  root.position.y = ground
  root.rotation.order = 'YXZ'
  const rig = (man as any).rig, foot = new THREE.Vector3(), knee = new THREE.Vector3(), grip = { L: new THREE.Vector3(), R: new THREE.Vector3() }
  // he is halfway across the picture already when somebody arrives
  let x = -7.5, way = 1, speed = 2.9, wait = 0, turn = 0, rang = false
  return {
    root,
    get x() { return x },
    /** Sends him round again from here. */
    from(at: number, dir = 1) { x = at; way = dir; wait = 0; rang = false },
    step(dt: number, t: number, ring: (x: number) => void) {
      if (wait > 0) {
        wait -= dt
        ;(light.pass as any).value = 0
        root.visible = false
        if (wait <= 0) { way = -way; x = -way * 14; speed = rnd.range(2.6, 3.4); rang = false }
        return
      }
      root.visible = true
      x += way * speed * dt
      if (x * way > 14) wait = rnd.range(13, 26)
      if (!rang && x * way > -3.4) { rang = true; ring(x) }
      const wobble = Math.sin(t * 1.9) * 0.02
      root.position.set(x, ground, -4.75 - way * 0.35 + Math.sin(x * 0.5) * 0.12)
      root.rotation.set(0, way * Math.PI / 2 + Math.sin(x * 0.5) * -0.05, wobble)
      turn += (speed * dt) / WHEEL
      for (const w of wheels) w.rotation.x = turn
      root.updateMatrixWorld()
      for (const s of ['L', 'R'] as const) man.reach(s, root.localToWorld(grip[s].set(s === 'L' ? 0.25 : -0.25, 1.05, 0.3)), 1)
      man.update(dt)
      // an easy gear: the feet go round once while the wheels go round two and a half times
      const a = turn / 2.5
      rig.fk()
      for (const s of ['L', 'R'] as const) {
        const q = a + (s === 'L' ? 0 : Math.PI)
        foot.set(s === 'L' ? 0.115 : -0.115, HUB.y + Math.cos(q) * CRANK + 0.075 - (SADDLE - SEAT), HUB.z + Math.sin(q) * CRANK - 0.02 + 0.1)
        rig.reach(`thigh${s}`, `calf${s}`, `foot${s}`, foot, knee.set(s === 'L' ? 0.12 : -0.12, 0.35, 1), 1)
      }
      const k = smooth(14 - Math.abs(x), 0, 4)
      ;(light.passing as any).value.set(x + way * 0.66, ground + 0.86, root.position.z)
      ;(light.pass as any).value = k * (1 + Math.sin(t * 23) * 0.04) * (1 - (light.morning as any).value * 0.7)
    },
  }
}
export type Cyclist = Awaited<ReturnType<typeof cyclist>>
