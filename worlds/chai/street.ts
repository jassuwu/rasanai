import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bumpMap, cameraPosition, color, diffuseColor, float, Fn, If, mix, mx_fractal_noise_float, mx_noise_float, normalWorld, normalize, positionLocal, positionWorld, smoothstep, uv, vec2, vec3 } from 'three/tsl'
import { matter } from './matter.ts'
import { clamp, drift, random } from '@core/feel'
import { person, type ClipName, type Person, type PersonId } from '@core/people'
import type { Man } from './men.ts'
import { beam, edgelight, GOLD, light, own, SUN, tone } from './place.ts'
import { gild } from './sun.ts'
import { shawl, type Look } from './shawl.ts'
import { cyclist } from './cyclist.ts'
import { dog } from './dog.ts'
import { flowers, wash } from './flowers.ts'
import { cap, muffler } from './wraps.ts'

/** Metres. Everything here lives behind the focus, so shape and light matter and detail does not. */
const WALL = -9.4
const ROAD = -0.13

type Box = [x: number, y: number, z: number, w: number, h: number, d: number]
const boxes = (list: Box[]) => mergeGeometries(list.map(([x, y, z, w, h, d]) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)))!

/**
 * The bright half of the sky is over the roofs behind us, so the upper storeys and the top of the bus are warm long before
 * the street is. Its edge is the roofline on our side, softened by the distance it crosses. Whatever stands out from the
 * wall has the sun itself on its left side.
 */
const OVER = new THREE.Vector3(-0.72, 0.3, 0.62).normalize()
function sunlit<M extends THREE.MeshStandardNodeMaterial>(m: M): M {
  const w = positionWorld, across = w.x.add(w.z.mul(0.86)) as any
  const roofs = mix(float(3.5), float(4.45), smoothstep(-9.1, -8.9, across)).add(mix(float(0), float(-0.75), smoothstep(-4.6, -4.4, across))).add(across.mul(0.035)) as any
  const past = w.y.sub(w.z.add(9.4).mul(-0.42)).sub(roofs.sub((light.morning as any).mul(0.55)))
  const facing = (normalWorld as any).dot(vec3(OVER.x, OVER.y, OVER.z)).max(0)
  const high = vec3(1, 0.53, 0.23).mul(light.sun as any).mul(facing).mul(smoothstep(0.55, 1.05, past)).mul(0.7) as any
  const day = Fn(() => {
    const out = vec3(0).toVar()
    If((light.sun as any).greaterThan(0.004), () => { out.assign(high.add(GOLD.mul(beam(w)).mul((normalWorld as any).dot(vec3(SUN.x, SUN.y, SUN.z)).max(0)).mul(1.5))) })
    return out
  })() as any
  m.emissiveNode = (diffuseColor as any).rgb.mul(0.8).add(0.035).mul(day).add(wash((diffuseColor as any).rgb))
  return m
}

/**
 * Nobody sees how broad a chest is under a shawl, but everybody sees a shirt come through the wool when he breathes in.
 * So the trunk is a little thinner there than it was, and only there.
 */
function thinner(p: Person, by: number) {
  const { position: at, normal: n, skinIndex, skinWeight } = p.parts.body.geometry.attributes, { bones, boneInverses } = p.parts.body.skeleton
  // the same for the arms that lie against the wool from inside, down to where the cuffs come out
  const arms = ['R', 'L'].map((s) => ({ own: ['arm', 'forearm'].map((b) => bones.indexOf(p.bone((b + s) as any))), wrist: new THREE.Vector3().setFromMatrixPosition(boneInverses[bones.indexOf(p.bone(('hand' + s) as any))].clone().invert()) }))
  const ramp = (x: number, a: number, b: number) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k) }
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), y = at.getY(i) / p.height
    let k = by * ramp(y, 0.44, 0.52) * ramp(y, 0.81, 0.765) * ramp(Math.abs(x), 0.27, 0.21)
    for (const { own, wrist } of arms) {
      let held = 0
      for (let c = 0; c < 4; c++) if (own.includes(skinIndex.getComponent(i, c))) held += skinWeight.getComponent(i, c)
      if (held) k += 0.012 * held * ramp(Math.hypot(x - wrist.x, at.getY(i) - wrist.y, at.getZ(i) - wrist.z), 0.05, 0.13)
    }
    if (k > 0) at.setXYZ(i, x - n.getX(i) * k, at.getY(i) - n.getY(i) * k, at.getZ(i) - n.getZ(i) * k)
  }
  at.needsUpdate = true
}

/** The bus's lamps on the ground in front of it. */
const HEAD = new THREE.Vector3(1, 0.85, -7.3), AIM = new THREE.Vector3(-1, -0.105, 0.05).normalize()
function headlamp(albedo: any) {
  const to = (positionWorld as any).sub(vec3(HEAD.x, HEAD.y, HEAD.z)), far = to.length()
  const l = to.div(far), cone = smoothstep(0.915, 0.998, l.dot(vec3(AIM.x, AIM.y, AIM.z)))
  return albedo.mul(vec3(1, 0.63, 0.29)).mul(cone).mul(l.y.negate().max(0)).div(far.mul(far)).mul(19).mul((light.morning as any).mul(-0.6).add(1))
}

export async function street() {
  const root = new THREE.Group()
  const across = Promise.all([flowers(WALL), cyclist(ROAD)])
  const rnd = random('street')
  const [road, plasterA, plasterB, plasterC, shutter, concrete] = await Promise.all([
    matter('asphalt_04', { repeat: [12, 6], roughness: 0.42 }), matter('painted_plaster_wall', { repeat: 2, tint: '#5f9a94' }), matter('yellow_plaster', { repeat: 2, tint: '#cfa565' }),
    matter('red_plaster_weathered', { repeat: 2, tint: '#b98a78' }), matter('painted_metal_shutter', { repeat: [1, 1] }), matter('concrete_floor_02', { repeat: 2 }),
  ])
  for (const m of [plasterA, plasterB, plasterC, shutter]) sunlit(m)
  const add = (g: THREE.BufferGeometry, m: THREE.Material, shadow = false) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = shadow; root.add(o); return o }

  // standing water keeps to the hollows and to the gutter; the rest of the road is only damp
  const hollows = mx_fractal_noise_float(positionWorld.xz.mul(vec2(0.42, 0.95)).add(3.1), 3) as any
  const gutter = smoothstep(0.42, 0.05, positionWorld.z.add(3.62).abs())
  const wetRoad = smoothstep(-0.15, 0.32, hollows.add(gutter.mul(0.5))) as any
  road.roughnessNode = mix(float(0.86), float(0.3), wetRoad)
  road.color.set('#8d8a86')
  // every lamp across the street hangs upside down in the wet, pulled long toward us
  road.emissiveNode = streaks(wetRoad).add(headlamp((diffuseColor as any).rgb)).add(wash((diffuseColor as any).rgb)).add(gild((diffuseColor as any).rgb, wetRoad.mul(0.7).add(0.1)))
  // what the counter cannot mirror
  const low: THREE.Object3D[] = [add(new THREE.PlaneGeometry(46, 12).rotateX(-Math.PI / 2).translate(0, ROAD, -9.3), road)]

  // the footpath we face: cast slabs, and a kerb somebody paints black and yellow every election
  const slab = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 })
  {
    const w = positionWorld, cell = w.xz.div(vec2(0.62, 0.62)), f = cell.fract().sub(0.5).abs()
    const joint = smoothstep(0.475, 0.492, f.x.max(f.y)), each = mx_noise_float((cell as any).floor().mul(3.7)).mul(0.22).add(1)
    const damp = smoothstep(-0.1, 0.4, mx_fractal_noise_float(w.xz.mul(1.3), 3)) as any
    const grit = mx_fractal_noise_float(w.xz.mul(34), 3).mul(0.2).add(1)
    slab.colorNode = vec3(0.3, 0.285, 0.265).mul(each).mul(grit).mul(mix(1, 0.55, damp)).mul(joint.mul(-0.7).add(1))
    slab.roughnessNode = mix(float(0.92), float(0.5), damp)
    slab.normalNode = bumpMap(joint.mul(-0.006).add(mx_noise_float(w.xz.mul(60)).mul(0.0012)), float(1))
  }
  slab.emissiveNode = headlamp((diffuseColor as any).rgb).add(gild((diffuseColor as any).rgb, 0.12))
  low.push(add(new THREE.PlaneGeometry(30, 2.9).rotateX(-Math.PI / 2).translate(0, 0, -1.75), slab))
  const kerb = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 })
  {
    const k = positionWorld.x.div(0.44).fract(), worn = smoothstep(-0.05, 0.6, mx_fractal_noise_float(positionWorld.mul(11), 3)) as any
    const paint = mix(vec3(0.62, 0.42, 0.05), vec3(0.03, 0.03, 0.032), smoothstep(0.49, 0.51, k))
    kerb.colorNode = mix(paint, vec3(0.27, 0.26, 0.24), worn.mul(0.5)).mul(smoothstep(0.0, 0.03, k).mul(smoothstep(1, 0.97, k)).mul(0.5).add(0.5))
  }
  kerb.emissiveNode = headlamp((diffuseColor as any).rgb).add(wash((diffuseColor as any).rgb))
  concrete.emissiveNode = wash((diffuseColor as any).rgb)
  const stones = (z: number) => { const g = new THREE.CapsuleGeometry(0.03, 30, 4, 10).rotateZ(Math.PI / 2).translate(0, 0.0, z), f = new THREE.BoxGeometry(30, 0.16, 0.2).translate(0, -0.055, z - 0.0); return mergeGeometries([g.toNonIndexed(), f.toNonIndexed(), new THREE.BoxGeometry(30, 0.02, 0.2).translate(0, 0.018, z).toNonIndexed()])! }
  low.push(add(stones(-3.26), kerb), add(stones(WALL + 1.6), kerb), add(boxes([[0, 0.02, WALL + 0.75, 46, 0.3, 1.6]]), concrete))

  // --- the other side of the road: four shopfronts under rooms people are still asleep in
  const lit: Box[] = [], cool: Box[] = [], dark: Box[] = [], trim: Box[] = []
  const fronts: [number, number, number, THREE.Material][] = [[-11.4, 5.2, 7.4, plasterB], [-6.0, 5.4, 6.2, plasterA], [-0.6, 5.2, 3.95, plasterC], [4.7, 5.2, 6.6, plasterB], [10.4, 6.0, 8.4, plasterA]]
  const shutters: Box[] = []
  for (const [x, w, h, m] of fronts) {
    // the lane the sun comes out of; the others keep the windows they had
    if (x < -9) { for (let i = 0; i < 5; i++) rnd(); continue }
    add(boxes([[x, h / 2, WALL - 1, w, h, 2]]), m)
    trim.push([x, 3.1, WALL + 0.25, w * 0.98, 0.14, 0.6], [x, h + 0.1, WALL - 0.9, w * 1.02, 0.2, 2.2])
    for (let i = -1; i <= 1; i += 2) {
      const sx = x + i * w * 0.24
      // one of them is already up
      shutters.push(Math.abs(sx + 1.85) < 0.1 ? [sx, 2.24, WALL + 0.03, w * 0.42, 0.62, 0.1] : [sx, 1.35, WALL + 0.03, w * 0.42, 2.4, 0.08])
      trim.push([sx, 2.72, WALL + 0.1, w * 0.45, 0.42, 0.12])
      for (let f = 0; f < (h > 7 ? 2 : h > 5 ? 1 : 0); f++) {
        const wy = 4.5 + f * 2.2
        const on = Math.abs(sx + 4.7) < 0.08 && !f ? 0.9 : Math.abs(sx - 3.45) < 0.08 && !f ? 0.8 : rnd()
        ;(on > 0.84 ? lit : on > 0.76 ? cool : dark).push([sx, wy, WALL + 0.02, 0.95, 1.25, 0.06])
        trim.push([sx, wy - 0.7, WALL + 0.12, 1.2, 0.08, 0.26], [sx, wy + 0.7, WALL + 0.12, 1.2, 0.08, 0.2], [sx, wy, WALL + 0.07, 0.05, 1.25, 0.05])
      }
    }
    if (rnd() > 0.35 && h > 5) { trim.push([x, 3.24, WALL + 0.65, w * 0.7, 0.1, 1.1]); for (let i = 0; i < 15; i++) trim.push([x - w * 0.33 + (i / 14) * w * 0.66, 3.72, WALL + 1.16, 0.025, 0.9, 0.025]); trim.push([x, 4.18, WALL + 1.16, w * 0.68, 0.05, 0.05]) }
  }
  // one shop never got its upstairs: a flat roof, a water tank, rods left for a floor that is coming one day
  const roof: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.5, 0.53, 0.95, 22).translate(-1.7, 4.72, WALL - 1.2), new THREE.CylinderGeometry(0.2, 0.5, 0.16, 22).translate(-1.7, 5.27, WALL - 1.2), new THREE.CylinderGeometry(0.21, 0.21, 0.09, 16).translate(-1.7, 5.38, WALL - 1.2), new THREE.BoxGeometry(1.3, 0.25, 1.2).translate(-1.7, 4.15, WALL - 1.2)]
  for (const x of [-3.0, -2.86, 0.55, 0.7, 1.75, 1.9]) for (const z of [-0.15, -0.5]) roof.push(new THREE.CylinderGeometry(0.012, 0.012, 0.8 + rnd() * 0.5, 5).rotateZ(rnd.range(-0.1, 0.1)).translate(x, 4.35, WALL + z))
  // a mast with its fishbone, and somebody's washing
  roof.push(new THREE.CylinderGeometry(0.016, 0.02, 1.9, 6).translate(1.15, 4.95, WALL - 0.8))
  for (let i = 0; i < 6; i++) roof.push(new THREE.CylinderGeometry(0.007, 0.007, 0.62 - i * 0.06, 5).rotateZ(Math.PI / 2).translate(1.15, 5.88 - i * 0.02, WALL - 0.5 - i * 0.12))
  roof.push(new THREE.CylinderGeometry(0.007, 0.007, 0.75, 5).rotateX(Math.PI / 2).translate(1.15, 5.83, WALL - 0.8))
  const far: Box[] = [[-3.4, 3.1, WALL - 9, 3.4, 6.2, 2], [0.4, 2.6, WALL - 11, 3.2, 5.6, 2], [3.6, 3.4, WALL - 8, 2.6, 7.2, 2], [-7.5, 4, WALL - 12, 4, 9, 2]]
  shutter.color.set('#7f93a6')
  low.push(add(boxes(shutters), shutter))
  const trimM = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 })
  trimM.colorNode = mix(vec3(0.3, 0.29, 0.27), vec3(0.12, 0.12, 0.13), smoothstep(-0.2, 0.4, mx_noise_float(positionWorld.mul(1.7))))
  add(boxes(trim), sunlit(trimM))
  add(mergeGeometries(roof.map((g) => g.toNonIndexed()))!, sunlit(new THREE.MeshStandardNodeMaterial({ color: '#23242a', roughness: 0.6 })))
  add(boxes(far), sunlit(new THREE.MeshStandardNodeMaterial({ color: '#4a4a52', roughness: 1 })))
  add(boxes(dark), new THREE.MeshStandardNodeMaterial({ color: '#0c1118', roughness: 0.16 }))
  const glow = (c: string, k: number) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = tone(c).mul(own(k)).mul(mx_noise_float(positionWorld.mul(2.1)).mul(0.35).add(0.8)); return m }
  if (lit.length) add(boxes(lit), glow('#ff8a32', 0.42))
  if (cool.length) add(boxes(cool), glow('#9fd0dc', 0.38))
  // one shop is awake: a slit of light under a half-raised shutter
  const shop = new THREE.MeshBasicNodeMaterial()
  {
    const p = positionWorld, shelf = p.y.sub(0.16).div(0.3), row = shelf.floor(), f = shelf.fract()
    const item = p.x.mul(7).add(row.mul(3.3)), h = mx_noise_float(vec2(item.floor().mul(5.1), row.mul(2.7))).mul(0.5).add(0.5)
    const goods = smoothstep(h.mul(0.75).add(0.1), h.mul(0.75).add(0.02), f).mul(smoothstep(0.02, 0.12, item.fract())).mul(smoothstep(0.98, 0.86, item.fract()))
    const board = smoothstep(0.06, 0.03, f).add(smoothstep(0.95, 0.98, f))
    const hue = mix(vec3(0.5, 0.12, 0.05), vec3(0.62, 0.5, 0.2), mx_noise_float(vec2(item.floor().mul(9.7), row.mul(4.4))).mul(0.5).add(0.5))
    shop.colorNode = mix(mix(vec3(0.5, 0.2, 0.05), hue.mul(0.16), goods), vec3(0.06, 0.03, 0.015), board.mul(0.9)).mul(smoothstep(0.0, 1.1, p.y).mul(0.7).add(0.5))
  }
  add(boxes([[-7.35, 0.62, WALL + 0.09, 2.0, 0.92, 0.06]]), shop)
  // tube light over a doorway, and the lamps going away down the road
  add(boxes([[3.4, 2.95, WALL + 0.3, 1.1, 0.05, 0.05]]), glow('#d8f2ff', 7))
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 10, 8), glow('#ff9a3c', 16), 7)
  const M = new THREE.Matrix4()
  ;[[-13, 5.2, -7], [-9.7, 4.9, -16], [-6.4, 4.4, -24], [7.4, 4.6, -20], [-5.6, 2.9, -8.9], [-3.7, 4.1, -7.9], [12.6, 5, -9]].forEach(([x, y, z], i) => beads.setMatrixAt(i, M.makeTranslation(x, y, z)))
  root.add(beads)

  // --- poles and the wires that hold a town together
  const poleM = new THREE.MeshStandardNodeMaterial({ color: '#2a2725', roughness: 0.85 })
  const parts: THREE.BufferGeometry[] = []
  const tops: THREE.Vector3[] = []
  for (const [x, z] of [[-9, -7.9], [-2.9, -8], [6.7, -7.9]]) { parts.push(new THREE.CylinderGeometry(0.075, 0.11, 7, 10).translate(x, 3.5, z), new THREE.BoxGeometry(1.5, 0.09, 0.09).translate(x, 6.3, z), new THREE.BoxGeometry(1.1, 0.08, 0.08).translate(x, 5.7, z)); tops.push(new THREE.Vector3(x, 6.36, z)) }
  for (let i = 0; i < tops.length - 1; i++) for (let k = 0; k < 7; k++) {
    const a = tops[i].clone(), b = tops[i + 1].clone()
    a.x += (k % 4) * 0.4 - 0.6; b.x += (k % 4) * 0.4 - 0.6; a.y -= k > 3 ? 0.6 : 0; b.y -= k > 3 ? 0.6 : 0
    const mid = a.clone().lerp(b, 0.5); mid.y -= rnd.range(0.35, 1.0)
    parts.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 18, 0.014, 5))
  }
  for (const [ax, ay, bx, by, bz] of [[-2.9, 6.2, -1.4, 2.25, -0.6], [-2.9, 6.1, 4, 5.2, WALL], [6.7, 6.1, 2.6, 4.7, WALL]]) { const a = new THREE.Vector3(ax, ay, -8), b = new THREE.Vector3(bx, by, bz); const mid = a.clone().lerp(b, 0.5); mid.y -= 0.5; parts.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 24, 0.011, 5)) }
  add(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!, sunlit(poleM))

  const [stall, milk] = await across
  root.add(stall.root, milk.root)
  const cur = dog()
  cur.root.position.set(-0.9, 0, -2.92)
  cur.root.rotation.y = 0.42
  root.add(cur.root)

  const bus = makeBus()
  bus.group.position.set(1.15, 0, -6.1)
  root.add(bus.group)
  low.push(stall.root, milk.root, cur.root, ...bus.low)

  // --- men who have nowhere to be yet
  const people: Man[] = []
  const cast: { id: PersonId; at: [number, number, number]; turn: number; clip: ClipName; look: Look; wear?: [string, string]; seed: number }[] = [
    { id: 'kabir', at: [-1.28, 0, -2.1], turn: 0.5, clip: 'standC', look: { wool: '#5a4030', stripe: '#c39a6a', wide: 1.78, long: 1.02, pane: 0 }, seed: 3 },
    { id: 'dev', at: [0.86, 0, -2.75], turn: 0.55, clip: 'waiting', look: { wool: '#3d4a3a', stripe: '#a59b6d', wide: 1.62, long: 0.9, pane: 0.3 }, wear: ['#7d2f22', '#c98d4a'], seed: 8 },
    { id: 'gopal', at: [1.5, 0, -2.2], turn: -0.6, clip: 'stand', look: { wool: '#5f5a55', stripe: '#6e2b27', wide: 2.08, long: 1, pane: 0.12 }, wear: ['#4a4f5c', '#8b8f98'], seed: 15 },
  ]
  if (!location.search.includes('nopeople')) await Promise.all(cast.map(async (c) => {
    try {
      const [p, wool] = await Promise.all([person(c.id, { light: true, seed: c.seed }), shawl(c.id, c.look)])
      p.root.position.set(...c.at)
      p.root.rotation.y = c.turn
      p.play(c.clip, { at: c.seed })
      p.pose('huddle', 0.8)
      p.root.updateMatrixWorld()
      p.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = false; o.receiveShadow = true } })
      for (const part of ['body', 'head', 'hair'] as const) { const m = p.parts[part]?.material as THREE.MeshPhysicalNodeMaterial | undefined; if (m) m.emissiveNode = edgelight((diffuseColor as any).rgb, own(1.3)) }
      if (c.id === 'gopal') cap(p, ...c.wear!)
      if (c.id === 'dev') muffler(p, ...c.wear!)
      thinner(p, c.id === 'gopal' ? 0.024 : 0.013)
      p.root.add(wool.root)
      root.add(p.root)
      people.push({ id: c.id, p, shawl: wool, seed: c.seed, clip: c.clip })
    } catch (e) { console.warn('someone did not come', String(e)) }
  }))
  // whoever loaded first is not the one who stands on the left
  people.sort((a, b) => a.p.root.position.x - b.p.root.position.x)

  // --- the sky, from blue hour to first sun
  const skyM = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false })
  const d = normalize(positionWorld.sub(cameraPosition)) as any
  const up = d.y.clamp(0, 1)
  const night = mix(vec3(0.085, 0.135, 0.24), vec3(0.018, 0.034, 0.085), smoothstep(0, 0.5, up))
  const dawn = mix(vec3(0.5, 0.33, 0.26), vec3(0.085, 0.165, 0.33), smoothstep(0.02, 0.45, up))
  const east = smoothstep(0.9, -0.2, d.x.add(0.55)).mul(smoothstep(0.42, 0, up))
  // the disc itself is out of your sight, but the brass and the glasses see it
  const toward = d.dot(vec3(SUN.x, SUN.y, SUN.z)).max(0) as any
  const glare = vec3(1.3, 0.5, 0.11).mul(toward.pow(5)).add(vec3(3.2, 1.6, 0.5).mul(toward.pow(40))).add(vec3(60, 34, 14).mul(toward.sub(1).mul(900).exp())).mul(light.sun as any)
  const cloud = smoothstep(0.02, 0.5, mx_fractal_noise_float(vec3(d.x.mul(2.2), d.y.mul(9), d.z.mul(2.2)), 4))
  const m = light.morning as any
  skyM.colorNode = mix(night.add(vec3(0.3, 0.135, 0.075).mul(east)), dawn.add(vec3(0.5, 0.22, 0.08).mul(east)), m).mul(cloud.mul(0.3).add(0.86)).mul(mix(1.0, 1.05, m)).add(glare.mul(0.34))
  const sky = new THREE.Mesh(new THREE.SphereGeometry(55, 32, 20), skyM)
  sky.renderOrder = 12
  root.add(sky)

  // crows leave the wires when it is light enough to see them go
  const wing = new THREE.BufferGeometry()
  wing.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.32, 0.1, 0.05, 0, 0, -0.1, 0, 0, 0.13, 0.32, 0.1, 0.05, 0, 0, 0.13, 0, 0, -0.1]), 3))
  wing.computeVertexNormals()
  const CROWS = 9
  const crows = new THREE.InstancedMesh(wing, new THREE.MeshBasicNodeMaterial({ color: '#0b0c10', side: THREE.DoubleSide }), CROWS)
  crows.frustumCulled = false
  root.add(crows)
  const bird = Array.from({ length: CROWS }, () => ({ d: rnd.range(0, 9), y: rnd.range(6.2, 9.2), z: rnd.range(-17, -12), v: rnd.range(2.3, 3.4), f: rnd.range(17, 23) }))
  const cm = new THREE.Matrix4(), cq = new THREE.Quaternion(), ce = new THREE.Euler(), cp = new THREE.Vector3(), cs = new THREE.Vector3()
  let flown = 0
  return {
    root, bus, people, road, milk, cur, low,
    step(dt: number, t: number, ring: (x: number) => void, high: THREE.Vector3 | null) {
      stall.step(dt); milk.step(dt, t, ring); cur.step(dt, t, high, milk.x)
      if ((light.morning as any).value > 0.42) flown += dt
      for (let i = 0; i < CROWS; i++) {
        const b = bird[i], x = -13 - b.d + flown * b.v
        const flap = Math.sin(t * b.f * 0.55 + i * 2) * (Math.sin(t * 0.8 + i) > -0.3 ? 1 : 0.15)
        cp.set(flown ? ((x + 24) % 48) - 24 : -30, b.y + Math.sin(t * 0.7 + i) * 0.25, b.z)
        cm.compose(cp, cq.setFromEuler(ce.set(0, Math.PI / 2, 0)), cs.set(1, 1 + flap * 3.2, 1))
        crows.setMatrixAt(i, cm)
      }
      crows.instanceMatrix.needsUpdate = true
      bus.step(dt, t)
    },
  }
}

const LAMPS: [x: number, y: number, z: number, r: number, c: [number, number, number], long: number][] = [
  [1.03, 0.98, -6.4, 0.15, [7, 4.2, 1.7], 0.95], [1.03, 0.98, -8.1, 0.15, [5.4, 3.3, 1.3], 0.95], [-7.35, 0.62, WALL, 1.0, [1.3, 0.72, 0.3], 0.9],
  [5.6, 2.2, -6.0, 3.6, [0.34, 0.42, 0.36], 0.8], [3.4, 2.95, WALL, 0.6, [0.9, 1.05, 1.15], 1.5], [-9.7, 4.9, -16, 0.35, [5, 2.5, 0.8], 2.6],
  [-1.75, 1.35, WALL + 0.5, 0.8, [1.5, 0.7, 0.2], 0.9], [-3.7, 4.1, -7.9, 0.22, [4.2, 1.9, 0.5], 2.4], [-6.4, 4.4, -24, 0.4, [3.4, 1.7, 0.5], 3],
]
function streaks(wet: any) {
  const v = normalize(positionWorld.sub(cameraPosition)) as any
  const ripple = mx_fractal_noise_float(positionWorld.xz.mul(vec2(2.2, 5.5)), 3) as any
  const dir = (vec3 as any)(v.x.add(ripple.mul(0.016)), v.y.negate(), v.z)
  let sum: any = vec3(0)
  for (const [x, y, z, r, c, long] of LAMPS) {
    const k = float(z).sub(positionWorld.z).div(dir.z)
    const dx = positionWorld.x.add(dir.x.mul(k)).sub(x).div(r * 1.15 + 0.1), dy = dir.y.mul(k).sub(y).div(r + long)
    sum = sum.add(vec3(...c).mul(dx.mul(dx).add(dy.mul(dy)).negate().exp()))
  }
  {
    // whoever drives past carries his own streak along
    const p = light.passing as any, k = p.z.sub(positionWorld.z).div(dir.z)
    const dx = positionWorld.x.add(dir.x.mul(k)).sub(p.x).div(0.24), dy = dir.y.mul(k).sub(p.y).div(1.2)
    sum = sum.add(vec3(6, 4.1, 2).mul(dx.mul(dx).add(dy.mul(dy)).negate().exp()).mul(k.greaterThan(0).select(float(1), float(0))).mul(light.pass as any))
  }
  const grazing = v.y.negate().oneMinus().clamp(0, 1).pow(4).mul(0.85).add(0.06)
  return sum.mul(grazing).mul(wet.mul(0.9).add(0.07)).mul((light.morning as any).mul(-0.75).add(1)).mul(0.8)
}

/** The first bus of the day, waiting with its lights on for a driver who is at a stall like this one. */
function makeBus() {
  const group = new THREE.Group()
  const L = 9.6, H = 2.75, W = 2.4, base = 0.42
  const paint = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.4 })
  const y = positionLocal.y
  const dirt = smoothstep(1.4, 0.4, y.add(mx_fractal_noise_float(positionLocal.mul(1.6), 3).mul(0.5)))
  const band = smoothstep(1.12, 1.13, y).mul(smoothstep(1.52, 1.51, y))
  paint.colorNode = mix(mix(color('#9c2a1f'), color('#d9cdb4'), band.add(smoothstep(2.5, 2.52, y)).clamp(0, 1)), color('#4a4038'), dirt.mul(0.7))
  sunlit(paint)
  const shell = new THREE.Shape()
  const r = 0.28
  shell.moveTo(r, base); shell.lineTo(L - 0.1, base); shell.lineTo(L, base + 0.2); shell.lineTo(L, base + H - r); shell.quadraticCurveTo(L, base + H, L - r, base + H); shell.lineTo(r, base + H); shell.quadraticCurveTo(0.02, base + H, 0.0, base + H - r); shell.lineTo(-0.06, base + 0.9); shell.lineTo(-0.06, base + 0.15); shell.quadraticCurveTo(-0.04, base, r, base)
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shell, { depth: W, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 3 }).translate(0, 0, -W), paint)
  body.receiveShadow = true
  group.add(body)
  const inside = new THREE.MeshBasicNodeMaterial()
  const u = uv() as any
  // tube lights through breath and dust on the glass, somebody's head against one pane
  const fogged = mx_fractal_noise_float(vec3(positionLocal.x.mul(2.2), positionLocal.y.mul(3), 1), 3).mul(0.35).add(0.8)
  inside.colorNode = mix(vec3(0.36, 0.5, 0.46), vec3(0.9, 0.98, 0.86), smoothstep(0.1, 0.95, u.y)).mul(fogged).mul(0.62)
  const panes: THREE.BufferGeometry[] = []
  for (let i = 0; i < 7; i++) panes.push(new THREE.PlaneGeometry(0.98, 0.86).translate(1.62 + i * 1.12, 2.2, 0.068))
  const glass = new THREE.Mesh(mergeGeometries(panes)!, inside)
  group.add(glass)
  const bars: THREE.BufferGeometry[] = []
  for (let i = 0; i < 7; i++) for (let k = 0; k < 3; k++) bars.push(new THREE.BoxGeometry(1.0, 0.018, 0.018).translate(1.62 + i * 1.12, 1.98 + k * 0.17, 0.09))
  const chrome = new THREE.MeshStandardNodeMaterial({ color: '#6d6a66', metalness: 0.7, roughness: 0.5 })
  group.add(new THREE.Mesh(mergeGeometries(bars)!, chrome))
  const heads = new THREE.Mesh(mergeGeometries([[2.3, 2.02], [5.55, 2.0], [6.75, 2.05]].map(([x, hy]) => new THREE.SphereGeometry(0.13, 14, 10).scale(0.8, 1.15, 0.2).translate(x, hy - 0.12, 0.08)))!, new THREE.MeshBasicNodeMaterial({ color: '#0d1210' }))
  group.add(heads)
  // front, seen from the side: windscreen glow and two lamps in the mist
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.86, 1.15).rotateY(-Math.PI / 2).rotateZ(-0.05).translate(-0.12, 2.15, -W / 2), inside)
  group.add(screen)
  const lampM = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(26, 19, 10) })
  for (const z of [-0.32, -W + 0.32]) group.add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 12).scale(0.5, 1, 1).translate(-0.12, 0.98, z), lampM))
  const tyre = new THREE.MeshStandardNodeMaterial({ color: '#121111', roughness: 0.9 })
  const hubM = new THREE.MeshStandardNodeMaterial({ color: '#5a2a1e', roughness: 0.75 })
  const arch = new THREE.MeshBasicNodeMaterial({ color: '#050506' })
  for (const x of [1.9, 7.3]) group.add(new THREE.Mesh(new THREE.CircleGeometry(0.58, 32, -0.12, Math.PI + 0.24).translate(x, 0.47, 0.066), arch))
  // nothing under a bus but dark
  const under = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: '#020304' })
  { const v = (uv() as any).sub(0.5).abs().mul(2); under.opacityNode = smoothstep(1, 0.72, v.x).mul(smoothstep(1, 0.45, v.y)).mul(0.85) }
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(L + 1.2, W + 1.5).rotateX(-Math.PI / 2).translate(L / 2, 0.012, -W / 2 + 0.25), under))
  for (const x of [1.9, 7.3]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.3, 32).rotateX(Math.PI / 2), tyre); t.position.set(x, 0.47, -0.04); group.add(t); const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.34, 20).rotateX(Math.PI / 2), hubM); hub.position.set(x, 0.47, -0.04); group.add(hub) }
  let idle = 0
  return {
    group, low: group.children.filter((o) => o !== body && o !== glass && o !== screen),
    step(dt: number, t: number) { idle += dt; group.position.y = ROAD + Math.sin(t * 41) * 0.0012 + drift(t * 3, 90) * 0.001 },
  }
}
