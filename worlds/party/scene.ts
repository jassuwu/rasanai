import * as THREE from 'three/webgpu'
import { lights } from 'three/tsl'
import { model } from '@core/assets'
import type { Stage } from '@core/stage'
import { rig, slash } from './air'
import { beyond, LAMPS } from './beyond'
import { cloth } from './cloth'
import { basin, bath, bulbs, radiator, shelf, toilet, V } from './fixtures'
import { fuse, mesh, slab } from './geo'
import { guests, self } from './guests'
import { leaf } from './leaf'
import { mirror } from './mirror'
import { HANDS } from './hands'
import { mix, normalWorld, positionWorld, reflectIn, smoothstep, stuffOut, uniform, vec3 } from './mats'
import { BASIN, BATH, DOOR, MIRROR, ROOM, TOILET, WINDOW } from './plan'
import { Planar } from './planar'
import { bottles, candle, cord, cup, glassware, loadPrint, mug, paste, roll, sadPlant, simple, stickerMaker, tumbler, wineBottle } from './props'
import { shell } from './room'
import { softShadow } from './soft'

/** Builds the place once and hands back everything that moves. */
export async function build(st: Stage, env: THREE.Texture) {
  const { scene } = st
  const u = {
    bulb: uniform(1), street: uniform(1), level: uniform(0.8), thick: uniform(0.055),
    a: uniform(new THREE.Color('#ff4f7b')), b: uniform(new THREE.Color('#5a4bff')), glow: uniform(new THREE.Color('#ff4f7b')), seep: uniform(1), feet: uniform(new THREE.Vector4(-1, -1, -1, -1)),
  }
  reflectIn(env)
  const blow = glassware(env, u), wick = candle(blow, u)
  const floorView = new Planar(V(ROOM.x0, 0, ROOM.z0), V(ROOM.x1 - ROOM.x0, 0, 0), V(0, 0, ROOM.z1 - ROOM.z0), 416, 504)
  const room = shell(floorView.target.texture, u)
  floorView.hide.push(room.floor)
  const door = leaf(), sink = basin(), lamp = bulbs(u), sh = shelf(), wc = toilet(), rad = radiator(), glass = mirror({ bulb: u.bulb, flick: wick.flick })
  const [tub, party, crew, you, fabrics, plant, duck, cleaner] = await Promise.all([bath(), beyond(u), guests(), self(), cloth(rad.top, rad.z), sadPlant(), model('rubber_duck_toy').then((o) => simple(o, 0.35)), model('multi_cleaner_bottle').then((o) => simple(o, 0.4)), loadPrint()])
  scene.add(room.root, door.pivot, door.keep, sink.root, lamp.root, sh.root, tub.root, wc.root, rad.root, glass.root, party.root, crew.root, you.root, fabrics.root)

  // --- the shelf, left to right: candle, brushes, paste, water
  const put = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; scene.add(o); return o }
  put(wick.root, MIRROR.x - 0.215, sh.y, ROOM.z0 + 0.06, 0.25)
  put(mug(), MIRROR.x - 0.115, sh.y, ROOM.z0 + 0.05, -0.7)
  const water = tumbler(blow, { bulb: u.bulb, lampAt: lamp.at }); put(water.root, MIRROR.x + 0.195, sh.y, ROOM.z0 + 0.062)
  const tube = paste(); tube.position.set(MIRROR.x - 0.02, sh.y + 0.013, ROOM.z0 + 0.075); tube.rotation.set(Math.PI / 2, 0, -1.2); scene.add(tube)
  const bottle = bottles()
  put(bottle('rose'), MIRROR.x + 0.115, sh.y, ROOM.z0 + 0.04, 0.2)
  put(bottle('soap'), BASIN.x + 0.205, BASIN.y + 0.0005, ROOM.z0 + 0.062, -0.35)
  // along the edge of the bath and on the cistern: nobody knows whose
  const rim = BATH.h + 0.0005
  put(bottle('honcho'), BATH.x0 + 0.62, rim, BATH.z1 - 0.035, Math.PI + 0.2); put(bottle('moss'), BATH.x0 + 0.72, rim, BATH.z1 - 0.032, Math.PI - 0.15); put(bottle('mint'), BATH.x0 + 0.81, rim, BATH.z1 - 0.034, Math.PI + 0.1)
  put(bottle('coco'), BATH.x0 + 0.92, rim, BATH.z1 - 0.036, Math.PI - 0.4); put(bottle('plain'), BATH.x0 + 1.03, rim, BATH.z1 - 0.038, Math.PI + 0.3)
  const fallen = bottle('baby'); fallen.position.set(BATH.x0 + 1.17, rim + 0.022, BATH.z1 - 0.045); fallen.rotation.set(0, 0.2, Math.PI / 2); scene.add(fallen)
  duck.scale.setScalar(0.32); put(duck, BATH.x0 + 1.33, rim, BATH.z1 - 0.04, Math.PI - 0.5)
  const cupA = cup('#b23327'), cupB = cup('#e3ded0')
  put(cupA, ROOM.x0 + 0.1, wc.top, TOILET.z - 0.13); put(cupB, BASIN.x - 0.215, BASIN.y, ROOM.z0 + 0.075)
  cleaner.scale.setScalar(0.95); put(cleaner, ROOM.x0 + 0.09, 0, TOILET.z - 0.32, 1.2)
  put(wineBottle(), 0.02, 0, 0.58, 0.4)
  put(plant, ROOM.x0 + 0.035, WINDOW.y - WINDOW.h / 2 + 0.007, WINDOW.z + 0.08, 0.8)
  const paper = roll(); paper.position.set(ROOM.x0 + 0.075, 0.68, TOILET.z + 0.36); paper.rotation.y = Math.PI / 2; scene.add(paper)
  const string = cord(-0.055, ROOM.z0 + 0.17); scene.add(string.root)

  // --- stickers
  const stick = stickerMaker(), W = DOOR.x1 - DOOR.x0, L = (x: number) => -W + x
  const onDoor = (n: Parameters<typeof stick.stick>[1], x: number, y: number, w: number, r = 0, raised = false) => stick.stick(door.pivot, n, L(x), y, raised ? 0.0002 : -0.0088, w, r, raised ? 0.004 : 0.002)
  onDoor('note', 0.092, 1.33, 0.155, -0.03, true)
  onDoor('landing', 0.235, 1.6, 0.17, 0.05); onDoor('orange', 0.205, 1.43, 0.06, -0.3); onDoor('smile', 0.285, 1.27, 0.066, 0.2); onDoor('cat', 0.51, 1.58, 0.082, -0.06); onDoor('late', 0.565, 1.36, 0.084, 0.09); onDoor('soup', 0.485, 1.2, 0.075, -0.15)
  onDoor('strip', 0.4, 0.905, 0.25, 0.012, true); onDoor('tour', 0.505, 1.75, 0.095, 0.03); onDoor('plug', 0.255, 1.79, 0.072, 0.4); onDoor('hello', 0.24, 0.62, 0.15, -0.09); onDoor('ghost', 0.545, 0.55, 0.075, 0.1); onDoor('half', 0.5, 0.36, 0.09, -0.2)
  stick.stick(glass.root, 'star', MIRROR.x + 0.215, MIRROR.y + 0.275, glass.at.z + 0.0006, 0.07, 0.25)
  stick.stick(glass.root, 'eye', MIRROR.x - 0.225, MIRROR.y - 0.285, glass.at.z + 0.0006, 0.062, -0.12)
  const wallL = new THREE.Group(); wallL.position.set(ROOM.x0, 0, 0); wallL.rotation.y = Math.PI / 2; scene.add(wallL)
  stick.stick(wallL, 'jiggle', -TOILET.z - 0.02, 1.02, 0.001, 0.17, 0.03); stick.stick(wallL, 'phone', -TOILET.z + 0.42, 1.28, 0.001, 0.19, -0.02); stick.stick(wallL, 'bus', 0.5, 1.12, 0.001, 0.15, 0.05); stick.stick(wallL, 'tide', 0.72, 1.32, 0.001, 0.08, -0.1)
  const outside = new THREE.Group(); outside.position.set(0, 0, -DOOR.t); outside.rotation.y = Math.PI; door.pivot.add(outside)
  stick.stick(outside, 'loo', W * 0.5, 1.5, 0.0012, 0.2, -0.04)

  // --- light. One warm bulb does the work; the party leans in wherever it can
  const bulb = new THREE.SpotLight('#ffcb98', 10.5, 7, 1.36, 0.3, 2)
  bulb.position.copy(lamp.at).add(V(0, -0.004, 0.035)); bulb.target.position.set(-0.05, 0.25, 0.7)
  bulb.castShadow = true; bulb.shadow.mapSize.set(2048, 2048); bulb.shadow.bias = -0.0005; bulb.shadow.normalBias = 0.012; bulb.shadow.radius = 4; bulb.shadow.camera.near = 0.05; bulb.shadow.autoUpdate = false
  const glow = new THREE.PointLight('#ffcb98', 0.85, 6, 2); glow.position.copy(lamp.at).add(V(0, 0.005, 0.06))
  // what the pink tiles at the far end hand back
  const back = new THREE.PointLight('#ffb18c', 0.5, 5, 2); back.position.set(0.55, 1.45, 0.75)
  // The same for your own hands, except that it comes along to the door: out there it is your own warm light on your sleeve
  const sleeve = new THREE.PointLight('#ffb18c', 0.5, 9, 2); sleeve.position.copy(back.position); sleeve.updateMatrixWorld()
  const flame = new THREE.PointLight('#ff8a3a', 0.12, 2.4, 2); flame.position.set(MIRROR.x - 0.21, sh.y + 0.085, ROOM.z0 + 0.075)
  // the same candle once more, for the wet of an eye and nothing else
  const gleam = new THREE.PointLight('#ffa050', 0, 3, 2); gleam.position.copy(flame.position); gleam.updateMatrixWorld()
  const wash = new THREE.SpotLight('#ff4f7b', 60, 13, 0.5, 0.75, 2)
  wash.position.copy(LAMPS.a); wash.target.position.set(0.2, 0.55, -0.7)
  wash.castShadow = true; wash.shadow.mapSize.set(2048, 2048); wash.shadow.bias = -0.0006; wash.shadow.normalBias = 0.01; wash.shadow.radius = 5; wash.shadow.camera.near = 0.4; wash.shadow.autoUpdate = false
  for (const l of [bulb, wash]) (l.shadow as any).filterNode = softShadow
  const second = new THREE.SpotLight('#5a4bff', 40, 11, 0.5, 0.7, 2)
  second.position.copy(LAMPS.b); second.target.position.set(0.5, 0.5, -2.9)
  const table = new THREE.PointLight('#ff7a34', 2.6, 3.4, 2); table.position.set(-2.1, 1.15, -6.9)
  // The same two colours again from closer by and from the side, for the two whose faces you will be looking at.
  const kickA = new THREE.PointLight('#ff4f7b', 0, 5, 2), kickB = new THREE.PointLight('#5a4bff', 0, 5, 2); kickA.position.set(2.45, 1.95, -4.55); kickB.position.set(-1.35, 2.0, -4.35); kickA.updateMatrixWorld(); kickB.updateMatrixWorld()
  const air = rig(u, party.ball), spill = slash([0.42, 1.75, 1.1])
  scene.add(bulb, bulb.target, glow, back, flame, wash, wash.target, second, second.target, table, air.thrown)
  // what you actually see of the gap: a bright line with feet in it
  const slit = new THREE.MeshBasicNodeMaterial(); const { feet } = u
  const sx: any = positionWorld.x, foot = (c: any, w: number) => smoothstep(w, w * 0.45, sx.sub(c).abs())
  slit.colorNode = u.glow.mul(2.1).mul(mix(1, 0.05, foot(feet.x, 0.055).max(foot(feet.y, 0.05)).max(foot(feet.z, 0.06)).max(foot(feet.w, 0.05)))).add(vec3(0.02))
  const line = mesh(slab(W - 0.004, 0.011, 0.002, 0.0005), slit, { cast: false, receive: false }); line.position.set((DOOR.x0 + DOOR.x1) / 2, 0.0072, ROOM.z0 - DOOR.t - 0.01); scene.add(line)

  // A lamp in one room is nothing to the other, and code for lamps that cannot reach you is still code. Each surface gets
  // the short list, which halves what has to be compiled and what every pixel costs.
  const within: any = lights([bulb, glow, back, flame, wash]), without: any = lights([wash, table, air.thrown]), arms: any = lights([bulb, glow, sleeve, flame, wash])
  const under = (root: THREE.Object3D, by: any) => root.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const q of [m].flat() as THREE.NodeMaterial[]) if (q.lights) q.lightsNode = by })
  // everything that never moves becomes one thing
  const labels = stick.list.map((s) => s.mesh)
  if (fabrics.heap) party.root.add(fabrics.heap)
  fuse(party.root, [...party.cones, party.ball], stuffOut)
  fuse(door.pivot, [...door.moving, ...labels])
  fuse(scene, [door.pivot, sink.hot.head, sink.cold.head, string.root, party.root, crew.root, you.root, ...labels])
  under(scene, within); under(party.root, without); under(crew.root, lights([kickA, kickB, air.thrown])); party.boards.lightsNode = lights([wash, second, air.thrown, spill.light]) as any
  // nothing out there is lit by the bathroom's walls: in the dark it is the lamps, and the little they leave on the air
  const dusk: any = mix(u.b, u.a, normalWorld.x.mul(0.5).add(0.5)).mul(u.level).mul(0.022)
  for (const k of [party.root, crew.root]) k.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardNodeMaterial | undefined; if (m?.isMeshStandardNodeMaterial) m.envNode = dusk })
  // the bulb throws the shadow of a hand, the party does not
  bulb.shadow.camera.layers.enable(HANDS); wash.shadow.camera.layers.enable(3)

  ;(scene as any).fogNode = air.veil
  return { u, air, spill, dusk, reach: (o: THREE.Object3D) => under(o, within), dress: (o: THREE.Object3D) => under(o, arms), eyes: (o: THREE.Object3D) => under(o, lights([glow, gleam])), room, door, sink, lamp, shelf: sh, wc, rad, glass, party, crew, you, fabrics, plant, duck, wick, water, string, stickers: stick.list, floorView, lights: { bulb, glow, back, sleeve, flame, gleam, wash, second, table, kickA, kickB }, line, feet, shelfY: sh.y }
}
export type World = Awaited<ReturnType<typeof build>>
