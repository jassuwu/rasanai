// The rest of the street, half asleep: walls across the way, palms, wires with crows on them, a temple tower far off.
import * as THREE from 'three/webgpu'
import { Fn, float, floor, fract, mix, positionLocal, positionWorld, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { maps, model } from '@core/assets'
import { random } from '@core/feel'
import { makeBicycle } from './bicycle'
import { vnoise } from './flour'
import { block, metric, rod, solid, tube } from './make'

export interface Street {
  root: THREE.Group
  /** 0 by day, 1 when windows are lit */
  windows: { value: number }
  crows: THREE.Vector3[]
  update(t: number, dt: number): void
  startle(): void
}

export async function makeStreet(): Promise<Street> {
  const root = new THREE.Group()
  const rnd = random('street')
  const [plaster, cement] = await Promise.all([maps('white_rough_plaster', { repeat: 0.5 }), maps('concrete_floor_02', { repeat: 0.5 })])
  const windows = uniform(1)

  const cycle = makeBicycle()
  cycle.position.set(-0.17, 0, -1.98); cycle.rotation.set(0, Math.PI / 2 - 0.04, 0, 'YXZ'); cycle.rotateX(0.13)
  root.add(cycle)

  // --- houses across the way and further down on this side. Each one has its own colour of limewash.
  // What differs from house to house is a uniform, so that all of them share one shader.
  const house = (x: number, z: number, w: number, tall: number, depth: number, colour: string, number: number) => {
    const h: any = uniform(tall), seed: any = uniform(number)
    const m = new THREE.MeshPhysicalNodeMaterial({ normalMap: plaster.normalMap, roughness: 0.95 })
    const tint: any = uniform(new THREE.Color(colour))
    m.userData.seen = new THREE.Color(colour).multiplyScalar(0.7)
    m.colorNode = Fn(() => {
      const p: any = positionWorld
      const at: any = vec2(p.z.add(p.x.mul(0.7)), p.y)
      const t = texture(plaster.map, uv()).g.mul(0.9).add(0.25)
      const c: any = tint.mul(t).mul(vnoise(at.mul(1.7).add(seed)).mul(0.5).add(0.7)).toVar()
      c.mulAssign(mix(float(0.45), float(1), smoothstep(0, 0.6, p.y.add(vnoise(at.mul(5)).mul(0.3)))))
      // black rain streaks under every ledge
      c.mulAssign(float(1).sub(smoothstep(0.55, 0.85, vnoise(vec2(at.x.mul(9), at.y.mul(0.5)))).mul(smoothstep(h.mul(0.35), h, p.y)).mul(0.6)))
      return c
    })()
    const parts = [block([x, -0.1, z - w], [x + depth, tall, z], 0.03), block([x - 0.08, tall - 0.12, z - w - 0.06], [x + depth, tall + 0.06, z + 0.06], 0.02), block([x - 0.05, tall * 0.72, z - w * 0.8], [x + 0.1, tall * 0.72 + 0.07, z - w * 0.2], 0.02)]
    root.add(solid(parts, m))
    // door and barred window
    const dark = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.7, side: THREE.DoubleSide })
    const on: any = uniform(number % 3 === 0 ? 0.9 : 0)
    dark.colorNode = vec3(0.045, 0.03, 0.024)
    dark.emissiveNode = Fn(() => {
      const q: any = uv()
      const bars = step(0.16, fract(q.x.mul(7))).mul(step(0.05, fract(q.y.mul(3))))
      return vec3(1, 0.62, 0.27).mul(bars).mul(vnoise(q.mul(vec2(3, 2))).mul(0.6).add(0.5)).mul(windows).mul(on)
    })()
    const face = x > 0 ? -1 : 1, fx = x > 0 ? x : x + depth
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.95), dark)
    win.position.set(fx + face * 0.012, tall * 0.5, z - w * 0.28); win.rotation.y = (face * Math.PI) / 2
    const door = new THREE.MeshPhysicalNodeMaterial({ color: '#2c1a10', roughness: 0.75 })
    root.add(win, solid(block([fx - 0.03, 0, z - w * 0.72], [fx + 0.03, 1.95, z - w * 0.72 + 0.95], 0.01), door), solid(block([fx - (face > 0 ? 0 : 0.5), -0.05, z - w * 0.78], [fx + (face > 0 ? 0.5 : 0), 0.22, z - w * 0.5], 0.03), m))
  }
  const paints = ['#8c6a3f', '#4b7a86', '#9a7d5a', '#7f8c5d', '#a3654c', '#6f87a0', '#b09a72', '#5f8071']
  // the old low ones stand where the winter sun comes up, or the threshold would lie in shade until nine
  let z = 7
  for (let i = 0; i < 9; i++) { const w = rnd.range(4.2, 6.5), x = 5.1 + rnd.range(-0.25, 0.35), tall = rnd.pick([3, 3.3, 5.6, 3.1]); house(x, z, w, z > -20 && z - w < -7 ? 2.35 : tall, 5, paints[i % 8], i); z -= w + rnd.range(0.2, 1.3) }
  z = -9.8
  for (let i = 0; i < 7; i++) { const w = rnd.range(4.2, 6.5), d = rnd.range(-0.2, 0.3); house(-6 + d, z, w, rnd.pick([3, 3.2, 5.4]), 5, paints[(i + 5) % 8], i + 11); z -= w + rnd.range(0.2, 1.2) }

  // --- coconut palms over the roofs
  const bark = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.95 })
  bark.colorNode = mix(vec3(0.17, 0.13, 0.1), vec3(0.09, 0.066, 0.05), step(0.5, fract((positionLocal as any).y.mul(5))))
  bark.userData.seen = new THREE.Color(0.12, 0.09, 0.07)
  const leaf = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide, color: '#26361b' })
  const palm = (x: number, z2: number, h: number, lean: number) => {
    const top = new THREE.Vector3(x + lean, h, z2 + lean * 0.6)
    root.add(solid(tube([[x, -0.2, z2], [x + lean * 0.12, h * 0.4, z2], [x + lean * 0.5, h * 0.75, z2 + lean * 0.3], [top.x, top.y, top.z]], 0.13, { round: 8, along: 20 }), bark))
    const blades: number[] = []
    for (let f = 0; f < 19; f++) {
      const a = (f / 19) * 6.283 * 2.6 + rnd() * 0.5, up = rnd.range(-0.35, 1.1), L = rnd.range(2.3, 3.2)
      const at = (s: number) => new THREE.Vector3(top.x + Math.cos(a) * L * s * Math.cos(up * (1 - s * 0.3)), top.y + Math.sin(up) * L * s - s * s * L * 0.75, top.z + Math.sin(a) * L * s * Math.cos(up * (1 - s * 0.3)))
      const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a))
      for (let k = 2; k < 30; k++) {
        const s = k / 30, p0 = at(s), p1 = at(s + 0.02), len = 0.62 * Math.sin(Math.min(1, s * 1.25) * 2.6) + 0.08
        for (const d of [-1, 1]) {
          const tip = p0.clone().addScaledVector(side, d * len * 0.72).add(new THREE.Vector3((p1.x - p0.x) * 5, -len * (0.52 + rnd() * 0.3), (p1.z - p0.z) * 5))
          blades.push(p0.x, p0.y, p0.z, p1.x + (p1.x - p0.x) * 0.4, p1.y, p1.z + (p1.z - p0.z) * 0.4, tip.x, tip.y, tip.z)
        }
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3))
    g.computeVertexNormals()
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((blades.length / 3) * 2), 2))
    const mesh = new THREE.Mesh(g, leaf)
    root.add(mesh)
  }
  palm(8.6, -13, 8.6, -1.1); palm(10.5, -19, 10.4, 0.9); palm(-6.5, -24, 9.6, 1.4); palm(7.4, -31, 9, -0.7); palm(-3.4, -41, 10.5, 1); palm(12, -7, 9.2, -0.6)

  // --- poles and wires
  const post = new THREE.MeshPhysicalNodeMaterial({ map: cement.map, normalMap: cement.normalMap, roughness: 0.95, color: '#8d8578' })
  const line = new THREE.MeshBasicNodeMaterial({ color: '#0b0a0c' })
  const poles: THREE.Vector3[] = []
  for (let i = 0; i < 5; i++) {
    const pz = 3.5 - i * 11.5, px = 3.55
    poles.push(new THREE.Vector3(px, 6.35, pz))
    const g = new THREE.CylinderGeometry(0.07, 0.13, 6.8, 4, 1); g.rotateY(Math.PI / 4); g.translate(px, 3.2, pz)
    root.add(solid([metric(g), block([px - 0.72, 6.3, pz - 0.04], [px + 0.72, 6.38, pz + 0.04], 0.01), block([px - 0.5, 5.75, pz - 0.035], [px + 0.5, 5.81, pz + 0.035], 0.01)], post))
  }
  const hang = (a: THREE.Vector3, b: THREE.Vector3, sag: number, r = 0.006) => { const pts: [number, number, number][] = []; for (let i = 0; i <= 14; i++) { const u = i / 14; pts.push([a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - Math.sin(u * Math.PI) * sag, a.z + (b.z - a.z) * u]) } return tube(pts, r, { round: 4, along: 28 }) }
  const wires: THREE.BufferGeometry[] = []
  for (let i = 0; i < 4; i++) for (const dx of [-0.66, -0.22, 0.22, 0.66]) wires.push(hang(poles[i].clone().add(new THREE.Vector3(dx, 0.08, 0)), poles[i + 1].clone().add(new THREE.Vector3(dx, 0.08, 0)), 0.42 + dx * 0.1))
  wires.push(hang(poles[1].clone().add(new THREE.Vector3(-0.5, -0.5, 0)), new THREE.Vector3(-1, 2.95, -6), 0.3), hang(poles[1].clone().add(new THREE.Vector3(0.5, -0.5, 0)), new THREE.Vector3(5.2, 3.2, -9), 0.2))
  const wire = new THREE.Mesh(mergeAll(wires), line)
  root.add(wire)

  // --- a gopuram, no bigger than a thumbnail, where the bell comes from
  const tower: THREE.BufferGeometry[] = []
  const gx = 2.6, gz = -118
  for (let i = 0; i < 9; i++) { const w = 7.6 * (1 - i * 0.082), y = 3 + i * 2.15; tower.push(block([gx - w / 2, y, gz - w * 0.32], [gx + w / 2, y + 1.75, gz + w * 0.32], 0.12)); tower.push(block([gx - w / 2 - 0.35, y + 1.65, gz - w * 0.36], [gx + w / 2 + 0.35, y + 2.2, gz + w * 0.36], 0.16)); for (let k = -3; k <= 3; k++) tower.push(block([gx + k * w * 0.14 - 0.24, y + 2.1, gz + w * 0.3], [gx + k * w * 0.14 + 0.24, y + 2.9, gz + w * 0.36], 0.1)) }
  const crown = new THREE.CylinderGeometry(1.25, 1.25, 3.4, 20).rotateZ(Math.PI / 2).translate(gx, 23, gz)
  tower.push(metric(crown), block([gx - 5, -1, gz - 3], [gx + 5, 3.2, gz + 3], 0.1))
  for (let k = -2; k <= 2; k++) tower.push(metric(new THREE.ConeGeometry(0.17, 1.3, 8).translate(gx + k * 0.62, 24.8, gz)))
  root.add(solid(tower, new THREE.MeshPhysicalNodeMaterial({ color: '#6b5a4c', roughness: 1 }), false))

  // --- a neem over the wall, and small things at the edge of the road
  const [tree, stones] = await Promise.all([model('tree_small_02').catch(() => null), model('rock_moss_set_01').catch(() => null)])
  if (tree) { tree.scale.setScalar(1.35); tree.position.set(4.6, 0, -5.3); root.add(tree) }
  if (stones) { stones.scale.setScalar(0.35); stones.position.set(4.4, -0.05, -3); root.add(stones) }

  // --- crows on the wire
  const black = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, color: '#0d0e12', roughness: 0.45, sheen: 1, sheenColor: new THREE.Color('#26304a') })
  const crowShape = makeCrow()
  const crows: { g: THREE.Group; wings: THREE.Mesh[]; home: THREE.Vector3; phase: number; fly: number; wait: number; from: THREE.Vector3; to: THREE.Vector3; turn: number }[] = []
  const seats: [number, number, number][] = [[1, 0.36, -0.66], [1, 0.42, -0.66], [1, 0.71, -0.22], [0, 0.72, -0.66]]
  for (const [i, u, dx] of seats) {
    const g = new THREE.Group()
    const m = solid(crowShape, black, false)
    m.userData.small = true
    g.add(m)
    const a = poles[i], b = poles[i + 1]
    const home = new THREE.Vector3(a.x + dx, a.y + 0.08 - Math.sin(u * Math.PI) * (0.42 + dx * 0.1) + 0.005, a.z + (b.z - a.z) * u)
    g.position.copy(home); g.rotation.y = rnd() < 0.5 ? 0.3 : Math.PI + 0.2; g.scale.setScalar(1.15)
    const wings = [-1, 1].map((side) => { const w = new THREE.Mesh(wingShape(side), black); w.position.set(0.02, 0.14, side * 0.03); w.visible = false; g.add(w); return w })
    crows.push({ g, wings, home, phase: rnd() * 9, fly: -1, wait: 0, from: home.clone(), to: home.clone(), turn: g.rotation.y })
    root.add(g)
  }
  void floor

  return {
    root, windows: windows as any, crows: crows.map((c) => c.g.position),
    update(t, dt) {
      for (const c of crows) {
        if (c.wait > 0) { c.wait -= dt; if (c.wait <= 0) { c.fly = 0; c.from.copy(c.g.position) } }
        if (c.fly >= 0) {
          // off the wire, a slow loop over the lane, and back to the same place, as they do
          c.fly += dt / 7.5
          const u = Math.min(1, c.fly), e = u * u * (3 - 2 * u), r = Math.sin(u * Math.PI)
          const x = c.home.x - Math.sin(e * 6.283) * 3.4, z = c.home.z + (1 - Math.cos(e * 6.283)) * 3.2 * (c.phase > 4 ? 1 : -1), y = c.home.y + r * 1.9 - Math.max(0, 0.12 - u) * 3
          const dx = x - c.g.position.x, dz = z - c.g.position.z
          if (Math.hypot(dx, dz) > 1e-4) c.g.rotation.y = Math.atan2(-dz, dx)
          c.g.position.set(x, y, z)
          const beat = Math.sin(t * 25 + c.phase) * (u > 0.86 ? 0.55 : 0.9) + 0.15
          c.wings[0].rotation.x = -beat; c.wings[1].rotation.x = beat
          for (const w of c.wings) w.visible = true
          c.g.children[0].rotation.set(0, 0, -0.42)
          if (u >= 1) { c.fly = -1; c.g.position.copy(c.home); c.g.rotation.y = c.turn; for (const w of c.wings) w.visible = false }
          continue
        }
        const k = t * 0.7 + c.phase, beat = Math.floor(k), f = k - beat
        // they look about in jerks, and bow when they caw
        const turn = Math.sin(beat * 12.9898) * 0.5
        const last = Math.sin((beat - 1) * 12.9898) * 0.5
        c.g.children[0].rotation.y = last + (turn - last) * Math.min(1, f * 7)
        c.g.children[0].rotation.z = beat % 5 === 0 ? -Math.max(0, Math.sin(f * Math.PI * 3)) * 0.22 : 0
      }
    },
    startle() { crows.forEach((c, i) => { if (c.fly < 0) c.wait = 0.05 + i * 0.22 }) },
  }
}

function wingShape(side: number) {
  const s = new THREE.Shape()
  s.moveTo(0.1, 0); s.quadraticCurveTo(0.13, 0.2, 0.05, 0.4); s.lineTo(0.0, 0.43); s.lineTo(-0.03, 0.36); s.lineTo(-0.06, 0.38); s.lineTo(-0.075, 0.29); s.quadraticCurveTo(-0.13, 0.15, -0.1, 0)
  const g = new THREE.ShapeGeometry(s, 8)
  g.rotateX(side > 0 ? Math.PI / 2 : -Math.PI / 2)
  return g
}
function mergeAll(list: THREE.BufferGeometry[]) { return solid(list, new THREE.MeshBasicNodeMaterial()).geometry }

function makeCrow() {
  const parts: THREE.BufferGeometry[] = []
  const egg = (x: number, y: number, rx: number, ry: number, rz: number, tilt: number) => { const g = new THREE.SphereGeometry(1, 14, 10); g.scale(rx, ry, rz); g.rotateZ(tilt); g.translate(x, y, 0); return g }
  parts.push(egg(0, 0.12, 0.13, 0.068, 0.066, 0.55), egg(0.105, 0.225, 0.05, 0.043, 0.04, 0.2), egg(0.065, 0.18, 0.055, 0.05, 0.048, 0.8))
  const beak = new THREE.ConeGeometry(0.014, 0.065, 8); beak.rotateZ(-Math.PI / 2 - 0.12); beak.translate(0.178, 0.222, 0); parts.push(beak)
  const tail = block([-0.27, -0.005, -0.028], [-0.08, 0.009, 0.028], 0.004); tail.rotateZ(0.42); tail.translate(0.0, 0.1, 0); parts.push(tail)
  for (const s of [-1, 1]) { const w = egg(-0.045, 0.125, 0.135, 0.05, 0.016, 0.5); w.translate(0, 0, s * 0.055); parts.push(w, rod([0.01, 0.07, s * 0.022], [0.018, 0.0, s * 0.024], 0.0045, 5)) }
  return parts
}
