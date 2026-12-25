// A desk by a window, last period. The desk top is y = 0. You sit at +z, the window is ahead and to the left.
import * as THREE from 'three/webgpu'
import { Fn, float, fract, mix, mx_noise_float, normalWorld, positionWorld, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { hdri, maps, part, surface } from '@core/assets'
import type { Stage } from '@core/stage'
import { random } from '@core/feel'
import { makeDust } from './dust'

/** Toward the sun. */
export const SUN = new THREE.Vector3(-0.47, 0.44, -0.78).normalize()
export const WIN = { z: -0.78, x0: -1.02, x1: 0.42, y0: 0.16, y1: 1.72, bars: [-0.3], rails: [0.62, 1.16], bar: 0.02 }

export async function makeRoom(st: Stage) {
  const { scene } = st
  const r = random('desk')
  const [wood, plaster] = await Promise.all([
    maps('dark_wood', { repeat: [1.6, 1.1], rotate: 0 }), surface('painted_plaster_wall', { repeat: [2.2, 1.4], tint: '#d9c7a4' }),
  ])

  // --- light: one sun, through the window, soft at the bars and restless where the tree is
  const sun = new THREE.DirectionalLight('#ffcf98', 7.2)
  sun.position.copy(SUN).multiplyScalar(1.1)
  sun.target.position.set(0, 0, 0)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -0.24, right: 0.24, top: 0.24, bottom: -0.24, near: 0.5, far: 1.7 })
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.0008
  sun.shadow.radius = 2.4
  const leaves = uniform(1)
  const lit: any = Fn(([w]: any) => {
    const t = w.z.sub(WIN.z).div(-SUN.z)
    const p = vec2(w.x.add(t.mul(SUN.x)), w.y.add(t.mul(SUN.y)))
    const s = t.mul(0.0062).add(0.0008)
    const inside = (v: any, a: number, b: number) => smoothstep(s.negate(), s, v.sub(a)).mul(smoothstep(s.negate(), s, float(b).sub(v)))
    let k: any = inside(p.x, WIN.x0 + 0.03, WIN.x1 - 0.03).mul(inside(p.y, WIN.y0 + 0.03, WIN.y1 - 0.03))
    for (const b of WIN.bars) k = k.mul(inside(p.x, b - WIN.bar, b + WIN.bar).oneMinus())
    for (const b of WIN.rails) k = k.mul(inside(p.y, b - WIN.bar * 0.8, b + WIN.bar * 0.8).oneMinus())
    // Leaves a long way off: round soft gaps, slowly changing places.
    const c = st.uTime.mul(0.12)
    const q = p.mul(9).add(vec2(sin(c.mul(2.1).add(p.y.mul(3))).mul(0.18), sin(c.mul(1.7)).mul(0.1)))
    const blob = (o: any, f: number) => sin(o.x.mul(f).add(sin(o.y.mul(f * 0.7)).mul(1.7))).mul(sin(o.y.mul(f * 1.13).add(sin(o.x.mul(f * 0.6).add(1.3)).mul(1.5))))
    const l = blob(q, 1.1).add(blob(q.add(3.7), 2.3).mul(0.6)).add(blob(q.mul(1.2).add(7.1), 4.1).mul(0.3))
    const shade = smoothstep(0.35, 1.25, l.add(p.y.mul(0.35))).mul(0.6).mul(leaves)
    return k.mul(shade.oneMinus())
  })
  ;(sun as any).colorNode = uniform(sun.color).mul(uniform(sun.intensity)).mul(lit(positionWorld))
  scene.add(sun, sun.target)

  // --- the desk
  const top = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.4 })
  {
    const at = positionWorld.xz
    const scr = canvas(1024, 1024, (c) => scratches(c, r))
    scr.wrapS = scr.wrapT = THREE.RepeatWrapping
    const u = vec2(at.x, at.y).mul(vec2(1.55, 1.55)).add(vec2(0.31, 0.42))
    const d: any = texture(wood.map, u), n: any = texture(wood.normalMap, u), a: any = texture(wood.roughnessMap, u)
    const s: any = texture(scr, at.mul(2.1).add(0.13))
    // Varnish worn through where arms have rested.
    const worn = smoothstep(0.25, 0.75, sin(at.x.mul(7.1).add(1)).mul(sin(at.y.mul(5.3).add(0.6))).mul(0.5).add(0.5).add(s.b.sub(0.5)))
    ;(top as any).colorNode = d.rgb.mul(vec3(1.25, 1.02, 0.78)).mul(mix(float(0.86), float(1.35), worn.mul(0.45))).mul(mix(vec3(1), vec3(1.7, 1.55, 1.35), s.r.mul(0.65))).mul(s.g.mul(0.75).oneMinus())
    ;(top as any).roughnessNode = a.g.mul(0.32).add(0.2).add(worn.mul(0.24)).add(s.r.mul(0.3))
    void n
    top.clearcoat = 0
  }
  const desk = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.03, 1.14, 3, 0.006), top)
  desk.position.set(-0.05, -0.015, -0.12)
  desk.receiveShadow = desk.castShadow = true
  scene.add(desk)

  // --- wall and window
  const wall = new THREE.Group()
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, b = 0.004) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, b), m)
    mesh.position.set(x, y, z); mesh.receiveShadow = true
    wall.add(mesh)
    return mesh
  }
  const { x0, x1, y0, y1, z } = WIN
  box(4, 1.2, 0.18, 0, y0 - 0.6, z - 0.09, plaster); box(4, 1.2, 0.18, 0, y1 + 0.6, z - 0.09, plaster)
  box(2, y1 - y0, 0.18, x0 - 1, (y0 + y1) / 2, z - 0.09, plaster); box(2, y1 - y0, 0.18, x1 + 1, (y0 + y1) / 2, z - 0.09, plaster)
  const frame = new THREE.MeshPhysicalNodeMaterial({ color: '#7f9a86', roughness: 0.5 })
  {
    // Green gloss paint, forty coats, chipped to wood at the corners.
    const g = positionWorld
    const chip = mx_noise_float(g.mul(vec3(130, 74, 130))).add(mx_noise_float(g.mul(19)).mul(0.8))
    ;(frame as any).colorNode = mix(vec3(0.2, 0.33, 0.27), vec3(0.27, 0.24, 0.17), smoothstep(0.78, 0.86, chip)).mul(smoothstep(-0.2, 1, normalWorld.z).mul(0.3).add(0.75))
  }
  const T = 0.055
  box(x1 - x0, T, 0.07, (x0 + x1) / 2, y0 + T / 2, z - 0.07, frame, 0.006); box(x1 - x0, T, 0.07, (x0 + x1) / 2, y1 - T / 2, z - 0.07, frame, 0.006)
  box(T, y1 - y0, 0.07, x0 + T / 2, (y0 + y1) / 2, z - 0.07, frame, 0.006); box(T, y1 - y0, 0.07, x1 - T / 2, (y0 + y1) / 2, z - 0.07, frame, 0.006)
  for (const b of WIN.bars) box(WIN.bar * 2.4, y1 - y0, 0.06, b, (y0 + y1) / 2, z - 0.07, frame, 0.006)
  for (const b of WIN.rails) box(x1 - x0, WIN.bar * 1.6, 0.045, (x0 + x1) / 2, b, z - 0.07, frame, 0.005)
  box(x1 - x0 + 0.16, 0.03, 0.17, (x0 + x1) / 2, y0 - 0.012, z + 0.03, frame, 0.008)
  scene.add(wall)
  // Sides and back, for whatever the light and a turned head may find.
  const far = surface('painted_plaster_wall', { repeat: [3, 2], tint: '#a08f70' })
  for (const [x, zz, ry] of [[-2.0, 1, Math.PI / 2], [2.0, 1, -Math.PI / 2], [0, 2.6, Math.PI]] as const) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.4), await far); m.position.set(x, 0.8, zz); m.rotation.y = ry; scene.add(m)
  }

  // --- outside
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(9, 8.8), new THREE.MeshBasicNodeMaterial())
  outside.position.set(-0.9, 2.5, -4.2)
  ;(outside.material as any).colorNode = Fn(() => {
    // Taller than the garden was painted, so that the top panes have sky in them too.
    const p: any = uv().mul(vec2(1, 8.8 / 6))
    const h = p.y
    const low = vec3(2.1, 1.15, 0.46), high = vec3(0.62, 0.68, 0.7)
    const s = mix(low, high, smoothstep(0.2, 0.95, h))
    // Where the sun is, seen from the desk.
    const c = vec2(0.5 + (SUN.x / -SUN.z * 4.2 + 0.9) / 9, 0.5 + (SUN.y / -SUN.z * 4.2 - 1.1) / 6)
    const d = p.sub(c).mul(vec2(9, 6)).length()
    const blaze = s.add(vec3(3.4, 1.95, 0.75).mul(smoothstep(1.7, 0, d).pow(2.4))).add(vec3(60, 42, 24).mul(smoothstep(0.26, 0.15, d)))
    const n = (f: number, o: number) => sin(p.x.mul(f).add(o).add(sin(p.y.mul(f * 0.8)).mul(1.4))).mul(sin(p.y.mul(f * 1.2).add(sin(p.x.mul(f * 0.7).add(o)).mul(1.6))))
    // A tree far out of focus: no leaves, only dark and light, and every gap a soft round disc of sky.
    const tree = n(9, 0.4).mul(0.6).add(n(19, 1.9).mul(0.4))
    const mass = smoothstep(-0.35, 0.55, tree.add(smoothstep(0.62, 0.16, h).mul(0.8)).sub(0.1).add(smoothstep(0.42, 0.05, p.x).mul(0.5)))
    const green = mix(vec3(0.1, 0.12, 0.035), vec3(0.42, 0.36, 0.08), smoothstep(2.4, 0.2, d))
    let gaps: any = float(0)
    for (const [f, o, size, k] of [[13, 0.3, 0.36, 0.5], [19, 4.7, 0.42, 0.42], [27, 9.1, 0.33, 0.4]] as const) {
      const g = p.mul(vec2(1.5, 1)).mul(f).add(o), id = g.floor(), e = fract(sin(id.x.mul(127.1).add(id.y.mul(311.7)).add(o)).mul(4375.5)), e2 = fract(e.mul(57.3))
      const r = g.fract().sub(vec2(0.5)).sub(vec2(e.sub(0.5), e2.sub(0.5)).mul(0.26)).length()
      gaps = gaps.add(smoothstep(size, size * 0.84, r).mul(smoothstep(0.45, 0.9, e2)).mul(smoothstep(0, size, r).mul(0.35).add(0.65)).mul(k))
    }
    return mix(blaze, green.add(blaze.mul(vec3(0.04, 0.05, 0.015))).add(blaze.mul(vec3(0.9, 0.95, 0.6)).mul(gaps)), mass)
  })()
  scene.add(outside)

  // --- what it all looks like in a wet film: a dark room with one bright window
  const env = new THREE.Scene()
  const glow = (w: number, h: number, x: number, y: number, z: number, c: THREE.ColorRepresentation, k: number, ry = 0, rx = 0) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, 0); env.add(mesh)
  }
  glow(6, 4, 0, 1, -0.9, '#8a7a5c', 0.12)
  const panes: [number, number][] = [[x0, WIN.bars[0]], [WIN.bars[0], x1]]
  const rows = [y0, ...WIN.rails, y1]
  for (const [a, b] of panes) for (let i = 0; i < rows.length - 1; i++) {
    const h = rows[i + 1] - rows[i] - 0.05
    glow(b - a - 0.06, h, (a + b) / 2, (rows[i] + rows[i + 1]) / 2, -0.78, i === 0 ? '#ffc98a' : i === 1 ? '#ffe2b8' : '#dfe8f0', i === 0 ? 5 : 7)
  }
  glow(6, 4, 0, 1, 2.6, '#6b5a42', 0.22); glow(5, 4, -2, 1, 1, '#6f6048', 0.2, Math.PI / 2); glow(5, 4, 2, 1, 1, '#8a7452', 0.34, Math.PI / 2)
  glow(6, 6, 0, 2.4, 1, '#b7a583', 0.26, 0, Math.PI / 2); glow(6, 6, 0, -0.1, 1, '#4a2f1a', 0.3, 0, Math.PI / 2)
  const pmrem = new THREE.PMREMGenerator(st.renderer)
  scene.environment = pmrem.fromScene(env, 0.012, 0.05, 20).texture
  scene.environmentIntensity = 0.42
  // The desk throws its own warm light back up at whatever hangs over it.
  scene.add(new THREE.HemisphereLight('#c9b79a', '#94583a', 0.95))

  const pages = await dress(scene, r)
  scene.add(makeDust(st, lit))
  return { sun, leaves, lit, top, pages }
}

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, srgb = false) {
  const el = document.createElement('canvas'); el.width = w; el.height = h
  draw(el.getContext('2d')!, w, h)
  const t = new THREE.CanvasTexture(el)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 8
  return t
}

/** r: pale scratches, g: ink and dirt, b: wear. */
function scratches(c: CanvasRenderingContext2D, r: ReturnType<typeof random>) {
  c.fillStyle = 'rgb(0,0,128)'; c.fillRect(0, 0, 1024, 1024)
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 260; i++) {
    const x = r() * 1024, y = r() * 1024, a = r.chance(0.6) ? r.range(-0.3, 0.3) : r() * 6.3, l = r.range(8, 180)
    c.strokeStyle = `rgba(255,0,0,${r.range(0.05, 0.5)})`; c.lineWidth = r.range(0.4, 1.3)
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r.range(-6, 6), y + Math.sin(a) * l * 0.5 + r.range(-6, 6), x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke()
  }
  // Names, dug in with a compass point.
  c.strokeStyle = 'rgba(255,120,0,0.75)'; c.fillStyle = 'rgba(200,255,0,0.65)'; c.font = '46px cursive'
  c.save(); c.translate(690, 260); c.rotate(-0.2); c.fillText('R + S', 0, 0); c.restore()
  for (let i = 0; i < 16; i++) { c.fillStyle = `rgba(0,255,0,${r.range(0.1, 0.5)})`; c.beginPath(); c.ellipse(r() * 1024, r() * 1024, r.range(1, 6), r.range(1, 5), 0, 0, 7); c.fill() }
}

async function dress(scene: THREE.Scene, r: ReturnType<typeof random>) {
  // The notebook, open, pushed aside to make room for the glue.
  const book = new THREE.Group()
  let right: THREE.Material = null!
  const page = (side: number, seed: string) => {
    const q = random(seed)
    const t = canvas(1024, 1400, (c, w, h) => {
      c.fillStyle = '#efe6cf'; c.fillRect(0, 0, w, h)
      c.strokeStyle = 'rgba(90,120,170,0.38)'; c.lineWidth = 1.6
      for (let y = 150; y < h; y += 44) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y + q.range(-0.6, 0.6)); c.stroke() }
      c.strokeStyle = 'rgba(190,60,60,0.45)'; c.beginPath(); c.moveTo(side > 0 ? 130 : 140, 0); c.lineTo(side > 0 ? 130 : 140, h); c.stroke()
      // Blue ballpoint, a child's hand: loops along the line, no words you can read.
      c.strokeStyle = 'rgba(28,44,120,0.82)'; c.lineWidth = 3; c.lineJoin = c.lineCap = 'round'
      const rows = side > 0 ? 13 : 26
      for (let k = 0; k < rows; k++) {
        let x = 160; const y = 144 + k * 44
        if (q.chance(0.1)) continue
        const end = q.chance(0.2) ? q.range(400, 700) : q.range(820, 970)
        while (x < end) {
          const word = q.range(30, 120), stop = Math.min(end, x + word)
          c.beginPath(); c.moveTo(x, y - 4)
          while (x < stop) { const u = q.range(9, 17), tall = q.chance(0.22) ? 30 : q.range(9, 17); c.bezierCurveTo(x + u * 0.2, y - tall, x + u * 0.9, y - tall, x + u * 0.55, y - 3); x += u; c.lineTo(x, y - q.range(2, 7)) }
          c.stroke(); x += q.range(14, 24)
        }
      }
      if (side > 0) { c.strokeStyle = 'rgba(50,50,60,0.55)'; c.lineWidth = 2.4; for (let k = 0; k < 5; k++) { c.beginPath(); c.ellipse(560 + k * 9, 1010 + k * 6, 150 - k * 17, 110 - k * 9, k * 0.3, 0, 7); c.stroke() } }
    }, true)
    const g = new THREE.PlaneGeometry(0.17, 0.235, 40, 20)
    g.rotateX(-Math.PI / 2)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), u = side > 0 ? x + 0.085 : 0.085 - x
      p.setY(i, 0.0035 + 0.009 * Math.exp(-((u - 0.028) ** 2) / 0.0006) - 0.007 * Math.exp(-u / 0.006) + Math.sin(p.getZ(i) * 21 + side) * 0.0006 * u / 0.17 + (u > 0.14 ? (u - 0.14) ** 2 * 3.2 : 0))
      p.setX(i, x + side * 0.085)
    }
    g.computeVertexNormals()
    const m = new THREE.Mesh(g, new THREE.MeshPhysicalNodeMaterial({ map: t, roughness: 0.86, side: THREE.DoubleSide }))
    if (side > 0) right = m.material
    m.receiveShadow = m.castShadow = true
    book.add(m)
    const block = new THREE.Mesh(new RoundedBoxGeometry(0.168, side > 0 ? 0.004 : 0.003, 0.233, 2, 0.001), new THREE.MeshPhysicalNodeMaterial({ color: '#d9cfb6', roughness: 0.9 }))
    block.position.set(side * 0.086, 0.0014, 0); block.receiveShadow = true
    book.add(block)
  }
  page(-1, 'left'); page(1, 'right')
  book.position.set(0.17, 0.001, -0.13)
  book.rotation.y = -0.34
  scene.add(book)

  const pencil = await part('stationery_supplies', 'stationery_supplies_pencil_used').catch(() => null)
  const eraser = await part('stationery_supplies', 'stationery_supplies_eraser').catch(() => null)
  if (pencil) { pencil.position.set(-0.2, 0.0, -0.16); pencil.rotation.y = 0.9; scene.add(pencil) }
  if (eraser) { eraser.position.set(-0.115, 0, -0.215); eraser.rotation.y = 0.5; scene.add(eraser) }
  void r
  return right
}
