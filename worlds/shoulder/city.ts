import * as THREE from 'three/webgpu'
import {
  Fn, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, exp, float, floor, fract, length, max, mix, mod, positionGeometry,
  positionWorld, sin, smoothstep, sqrt, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl'
import { clamp, random } from '@core/feel'
import type { Stage } from '@core/stage'
import type { Place, Rail } from './rail.ts'

/**
 * Everything beyond the glass, already out of focus. Each thing is a soft rectangle grown by the circle of confusion
 * of the eye that looks at it, so a street lamp is a disc, a lit window is a blurred window, and when the eye
 * finally focuses out there they all shrink to points. Drawn into its own small picture and read by the glass.
 */
export interface City {
  texture: THREE.Texture
  /** Radians. How wide a far point of light spreads. */
  blur: { value: number }
  /** Light coming in through the windows this frame, linear, for the lamps inside to borrow. */
  spill: THREE.Color
  /** Where the lamp that lends it stands, in the car's metres. */
  lamp: THREE.Vector3
  /** The street's own light: one soft band after another, sliding through the car. Its colour now, and where along the windows it is. */
  sweep: THREE.Color
  centre: number
  /** True when it comes in from behind you and lands on the seat across. */
  behind: boolean
  /** Compiles everything out there side by side, also what only comes past later. Nothing is drawn before that is done. */
  warm(): Promise<void>
  update(dt: number): void
}

interface Item { x: number; y: number; z: number; w: number; h: number; c: THREE.Color; v?: number; solid?: number; keep?: number }

const SODIUM = '#ff9236', WARM = '#ffc98a', COOL = '#bcd8ff', MINT = '#7fe9c8', RED = '#ff3a26', ROSE = '#ff6d9a', BLUE = '#4d8dff', GREEN = '#58ff9b'

export function city(st: Stage, rail: Rail): City {
  const { renderer, camera } = st
  const target = new THREE.RenderTarget(1024, 640, { type: THREE.HalfFloatType })
  target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter
  const scene = new THREE.Scene()
  const eye = camera.clone()
  const blur = uniform(0.02)
  const r = random('the way home')
  const lamp = (c: string, k: number) => new THREE.Color(c).multiplyScalar(k)
  const meshes: { mesh: THREE.InstancedMesh | THREE.Mesh; span: number; travel: any; on: any; k: (m: Record<Place, number>) => number }[] = []

  function layer(span: number, items: Item[], k: (m: Record<Place, number>) => number, o: { stretch?: number; flip?: boolean } = {}) {
    const n = items.length
    const at = new Float32Array(n * 4), size = new Float32Array(n * 4), col = new Float32Array(n * 3)
    items.forEach((i, j) => {
      at.set([i.x, i.y, i.z, i.v ?? 0], j * 4)
      size.set([i.w, i.h, i.solid ?? 0, i.keep ?? r()], j * 4)
      col.set([i.c.r, i.c.g, i.c.b], j * 3)
    })
    const g = new THREE.InstancedBufferGeometry()
    const q = new THREE.PlaneGeometry(2, 2)
    g.setAttribute('position', q.getAttribute('position'))
    g.setIndex(q.getIndex())
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4))
    g.setAttribute('size', new THREE.InstancedBufferAttribute(size, 4))
    g.setAttribute('col', new THREE.InstancedBufferAttribute(col, 3))
    g.instanceCount = n
    const m = new THREE.NodeMaterial()
    m.transparent = true
    m.depthTest = m.depthWrite = false
    m.blending = THREE.CustomBlending
    m.blendSrc = THREE.OneFactor
    m.blendDst = THREE.OneMinusSrcAlphaFactor
    m.blendEquation = THREE.AddEquation
    // All of these are numbers fed in, so that every layer is the same shader.
    const travel = uniform(0), on = uniform(1), round = uniform(span), tall = uniform(o.stretch ?? 1), under = uniform(o.flip ? 1 : 0)
    const A: any = attribute('at', 'vec4'), S: any = attribute('size', 'vec4'), C: any = attribute('col', 'vec3')
    const x = mod(A.x.add(travel).add(A.w.mul(st.uTime)), round).sub(round.mul(0.5))
    const centre = cameraViewMatrix.mul(vec4(x, mix(A.y, A.y.negate().sub(14), under), A.z, 1)).toVar()
    const dist = max(centre.z.negate(), 0.2)
    const coc = blur.mul(dist).toVar()
    const grow = vec2(coc, coc.mul(tall))
    const half = S.xy.add(grow)
    const p = varying(positionGeometry.xy.mul(half)) as any
    const wh = varying(S.xy) as any
    const c = varying(coc) as any
    // The same light spread over a larger disc is dimmer, but the eye forgives a lot, so only partly.
    const spread: any = S.x.add(0.01).mul(S.y.add(0.01)).div((half as any).x.mul((half as any).y)).pow(0.42)
    const thin = varying(spread) as any
    const tint = varying(C) as any
    const solid = varying(S.z) as any
    m.vertexNode = cameraProjectionMatrix.mul(centre.add(vec4((positionGeometry.xy as any).mul(half), 0, 0)))
    m.fragmentNode = Fn(() => {
      const q2 = vec2(p.x, p.y.div(tall))
      const d = length(max(abs(q2).sub(wh), 0)).div(c)
      const disc = smoothstep(1, 0.9, d).mul(smoothstep(0.35, 0.95, d).mul(0.45).add(0.72))
      const inside = max(abs(q2).sub(wh).x, abs(q2).sub(wh).y).div(c)
      const pane = smoothstep(0.95, -0.95, inside)
      const small = smoothstep(0.7, 0.25, wh.x.min(wh.y).div(c))
      const a = mix(pane, disc, small).mul(on)
      return vec4(tint.mul(a).mul(mix(thin, 1, solid.max(small.oneMinus()))), a.mul(solid))
    })()
    const mesh = new THREE.Mesh(g, m)
    mesh.frustumCulled = false
    mesh.renderOrder = meshes.length
    scene.add(mesh)
    meshes.push({ mesh, span, travel, on, k })
  }

  // --- sky: a low lid of cloud lit from below, and the shoulders of buildings against it
  const uTravel = uniform(0), uCity = uniform(1), uDark = uniform(0)
  {
    const m = new THREE.NodeMaterial()
    m.depthTest = m.depthWrite = false
    const h1 = (n: any) => fract(sin(n.mul(127.1)).mul(43758.5453))
    m.fragmentNode = Fn(() => {
      const e = positionWorld.y.sub(1.2).div(900)
      const x = positionWorld.x.div(900)
      const glow = exp(max(e, 0).mul(-7)).mul(uCity.mul(0.75).add(0.25))
      const sky = mix(vec3(0.0025, 0.0045, 0.0095), vec3(0.052, 0.034, 0.034), glow)
      const roof = (scale: number, shift: any, lo: number, hi: number) => {
        const u = x.sub(shift).mul(scale)
        const i = floor(u), f = fract(u)
        const h = mix(lo, hi, h1(i).pow(2.2)), hn = mix(lo, hi, h1(i.add(1)).pow(2.2))
        const b = blur.mul(scale).add(0.02)
        const top = mix(h, hn, smoothstep(float(1).sub(b), 1, f))
        return smoothstep(top.add(blur), top.sub(blur), e)
      }
      const far = roof(16, uTravel.div(900), 0.01, 0.11)
      const near = roof(5.5, uTravel.div(230), 0.0, 0.17)
      const ground = smoothstep(blur, blur.negate(), e.add(0.004))
      let c: any = mix(sky, vec3(0.011, 0.0095, 0.013), far.mul(0.85))
      c = mix(c, vec3(0.004, 0.0038, 0.0055), near.mul(uCity.mul(0.9).add(0.1)))
      c = mix(c, vec3(0.0025, 0.0028, 0.004), ground.mul(0.8))
      return vec4(c.mul(float(1).sub(uDark)), 1)
    })()
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6000, 3000), m)
    mesh.position.z = -900
    mesh.renderOrder = -1
    mesh.frustumCulled = false
    scene.add(mesh)
  }

  const pickLamp = () => {
    const k = r()
    return k < 0.42 ? SODIUM : k < 0.68 ? WARM : k < 0.84 ? COOL : r.pick([MINT, RED, ROSE, BLUE, GREEN])
  }
  // Far towers: columns of lit rooms, a red lamp on the tall ones.
  const towers: Item[] = []
  for (let i = 0; i < 70; i++) {
    const x = r() * 1800, z = -r.range(260, 640), floors = r.int(4, 24), wide = r.int(2, 6)
    const tone = r.chance(0.7) ? WARM : COOL
    for (let f = 0; f < floors; f++) for (let w = 0; w < wide; w++) if (r.chance(0.32)) {
      towers.push({ x: x + w * 4.6, y: 4 + f * 4 + r() * 0.6, z, w: 1, h: 0.8, c: lamp(tone, r.range(0.4, 2.2) * (r.chance(0.08) ? 2.4 : 1)) })
    }
    if (floors > 16) towers.push({ x: x + wide * 2.3, y: floors * 4 + 9, z, w: 0.5, h: 0.5, c: lamp(RED, 3.6) })
  }
  layer(1800, towers, (m) => (m.city + m.bridge * 0.9 + m.suburb * 0.25 + m.station * 0.35) * (1 - m.tunnel))
  // The same towers standing in the river.
  layer(1800, towers.filter((_, i) => i % 2 === 0), (m) => m.bridge * 0.4 * (1 - m.tunnel), { flip: true, stretch: 4.5 })

  // Streets at middle distance: lamps in rows, shop windows, signs, traffic with its own mind.
  const streets: Item[] = []
  for (let row = 0; row < 9; row++) {
    const z = -r.range(48, 170), step = r.range(17, 32), c = r.chance(0.72) ? SODIUM : COOL
    const from = r() * 640, long = r.range(120, 420)
    for (let x = 0; x < long; x += step) streets.push({ x: from + x, y: r.range(3.6, 5.4), z: z - x * 0.05, w: 0.16, h: 0.12, c: lamp(c, r.range(5, 9)) })
  }
  for (let i = 0; i < 190; i++) streets.push({ x: r() * 640, y: r.range(-0.5, 9), z: -r.range(40, 190), w: r.range(0.2, 0.7), h: r.range(0.2, 0.7), c: lamp(pickLamp(), r.range(1.2, 5)) })
  for (let i = 0; i < 26; i++) streets.push({ x: r() * 640, y: r.range(1, 7), z: -r.range(45, 120), w: r.range(1.2, 3.4), h: r.range(0.35, 1), c: lamp(r.pick([MINT, ROSE, BLUE, WARM, RED, GREEN]), r.range(0.5, 1.5)) })
  for (let i = 0; i < 46; i++) {
    const toward = r.chance(0.5)
    streets.push({ x: r() * 640, y: -1.4, z: toward ? -62 : -70, w: 0.2, h: 0.12, v: toward ? r.range(9, 13) : -r.range(9, 13), c: lamp(toward ? '#fff1d8' : RED, toward ? 7 : 4.5) })
  }
  layer(640, streets, (m) => (m.city + m.station * 0.15) * (1 - m.tunnel))

  // Suburb: a porch light, a road, a level crossing, and long stretches of nothing.
  const villas: Item[] = []
  for (let i = 0; i < 64; i++) {
    const x = r() * 760, z = -r.range(36, 260)
    villas.push({ x, y: r.range(-1, 4), z, w: r.range(0.3, 0.8), h: r.range(0.35, 0.8), c: lamp(r.chance(0.85) ? WARM : COOL, r.range(1, 5)) })
    if (r.chance(0.35)) villas.push({ x: x + r.range(1.5, 4), y: r.range(0, 4), z, w: 0.4, h: 0.5, c: lamp(WARM, r.range(0.6, 2)) })
  }
  for (let x = 0; x < 760; x += 42) villas.push({ x, y: 4.6, z: -52, w: 0.14, h: 0.1, c: lamp(SODIUM, 6) })
  layer(760, villas, (m) => m.suburb * (1 - m.tunnel))

  // Things close to the line: dark walls and trees that eat the lights, lamps that cross the glass in a breath.
  const close: Item[] = []
  for (let i = 0; i < 26; i++) close.push({ x: r() * 420, y: r.range(-3, 0.5), z: -r.range(15, 26), w: r.range(1.2, 9), h: r.range(3, 7), c: new THREE.Color(0.0035, 0.0035, 0.005), solid: 0.94 })
  for (let i = 0; i < 9; i++) {
    const x = r() * 420, y = r.range(2, 5)
    for (let w = 0; w < r.int(2, 5); w++) if (r.chance(0.7)) close.push({ x: x + w * 2.3, y, z: -14, w: 0.45, h: 0.6, c: lamp(WARM, r.range(0.35, 1.3)) })
  }
  for (let x = 0; x < 420; x += 52) close.push({ x: x + r() * 9, y: 5.2, z: -9.5, w: 0.09, h: 0.08, c: lamp(r.chance(0.8) ? SODIUM : COOL, 13) })
  for (let x = 20; x < 420; x += 140) close.push({ x, y: 2.6, z: -4.6, w: 0.05, h: 0.05, c: lamp(r.chance(0.5) ? RED : GREEN, 8) })
  layer(420, close, (m) => (m.city + m.suburb * 0.8 + m.station * 0.2) * (1 - m.tunnel))

  // Bridge: girders, one lamp each.
  const girders: Item[] = []
  for (let x = 0; x < 120; x += 12) {
    girders.push({ x, y: 1.6, z: -4.4, w: 0.12, h: 4, c: new THREE.Color(0.004, 0.004, 0.006), solid: 0.95 })
    if (x % 24 === 0) girders.push({ x: x + 6, y: 3.4, z: -4.3, w: 0.05, h: 0.05, c: lamp(COOL, 5) })
  }
  layer(120, girders, (m) => m.bridge * (1 - m.tunnel))

  // Tunnel: cables on a wall and a lamp every so often.
  const tube: Item[] = []
  tube.push({ x: 60, y: 1, z: -3.3, w: 90, h: 5, c: new THREE.Color(0.0028, 0.0027, 0.003), solid: 1 })
  for (const y of [0.9, 1.06, 1.9, 2.02]) for (let x = 0; x < 120; x += 7) tube.push({ x, y: y - Math.abs((x % 14) - 7) * 0.012, z: -3.25, w: 3.6, h: 0.018, c: new THREE.Color(0.014, 0.0125, 0.011), solid: 0.5 })
  for (let x = 0; x < 120; x += 15) tube.push({ x, y: 2.3, z: -3.2, w: 0.09, h: 0.03, c: lamp('#ffdca6', 5) })
  layer(120, tube, (m) => m.tunnel)

  // Platform: tiled wall, posters, columns, a machine that glows all night. Nobody.
  const deck: Item[] = []
  deck.push({ x: 28, y: 1.6, z: -8.6, w: 50, h: 2.8, c: new THREE.Color(0.2, 0.215, 0.2), solid: 1 })
  deck.push({ x: 28, y: 0.25, z: -8.5, w: 50, h: 0.42, c: new THREE.Color(0.03, 0.075, 0.07), solid: 1 })
  for (let x = 3; x < 56; x += 9.4) deck.push({ x, y: 1.75, z: -8.4, w: 1.5, h: 0.75, c: lamp(r.pick(['#d9a55e', '#7fa8c4', '#c96a4c', '#e6dcc0', '#6f9d86']), 0.42), solid: 1 })
  deck.push({ x: 28, y: -1.2, z: -5.8, w: 50, h: 1.25, c: new THREE.Color(0.1, 0.1, 0.092), solid: 1 })
  deck.push({ x: 28, y: 0.02, z: -4.1, w: 50, h: 0.03, c: new THREE.Color(0.42, 0.3, 0.05), solid: 1 })
  deck.push({ x: 17, y: 1, z: -8, w: 0.55, h: 0.95, c: lamp('#cfeaff', 1.5), solid: 1 }, { x: 17, y: 1.25, z: -7.9, w: 0.42, h: 0.5, c: lamp('#ffd7b0', 0.7), solid: 0.6 })
  deck.push({ x: 41, y: 0.45, z: -7.6, w: 1.1, h: 0.05, c: new THREE.Color(0.07, 0.045, 0.03), solid: 1 })
  for (let x = 0; x < 56; x += 7) deck.push({ x, y: 1.6, z: -5.2, w: 0.17, h: 3, c: new THREE.Color(0.085, 0.09, 0.088), solid: 1 })
  for (let x = 3.5; x < 56; x += 7) deck.push({ x, y: 3.5, z: -5.4, w: 0.62, h: 0.05, c: lamp('#e9f3ff', 5), solid: 0.2 })
  layer(56, deck, (m) => m.station)

  const spill = new THREE.Color()
  const old = { target: null as any }, tone = new THREE.Color(0, 0, 0), hash = (x: number) => { const v = Math.sin(x * 127.1 + 3.1) * 43758.5453; return v - Math.floor(v) }
  let lampN = NaN
  let open = false
  const out: City = {
    texture: target.texture, blur: blur as any, spill, lamp: new THREE.Vector3(0, 4.6, -12), sweep: new THREE.Color(0, 0, 0), centre: 0, behind: false,
    async warm() {
      const was = renderer.getRenderTarget()
      for (const l of meshes) l.mesh.visible = true
      renderer.setRenderTarget(target)
      const done = renderer.compileAsync(scene, eye)
      renderer.setRenderTarget(was)
      await done
      open = true
    },
    update(dt) {
      void dt
      const m = rail.mix
      for (const l of meshes) {
        l.travel.value = rail.travel % l.span
        l.on.value = clamp(l.k(m))
        l.mesh.visible = l.on.value > 0.003
      }
      uTravel.value = rail.travel % 90000
      uCity.value = clamp(m.city + m.bridge * 0.8 + m.station * 0.5 + m.suburb * 0.12)
      uDark.value = clamp(m.tunnel)
      // The street throws its lamps in, one every couple of seconds: mostly sodium, some white, now and then a signal.
      const street = rail.travel / 37, n = Math.floor(street), u = (street - n) * 2 - 1
      if (n !== lampN) {
        lampN = n
        const a = hash(n), b = hash(n + 0.37)
        tone.set(a < 0.46 ? SODIUM : a < 0.68 ? WARM : a < 0.84 ? COOL : a < 0.93 ? RED : GREEN).multiplyScalar((a < 0.84 ? 15 : a < 0.93 ? 6.5 : 8) * (0.75 + 0.5 * b))
        if (hash(n + 0.71) < 0.2) tone.setRGB(0, 0, 0)
        out.behind = hash(n + 0.53) < 0.36 && m.station < 0.1 && m.bridge < 0.5
      }
      const lamps = Math.max(m.city, m.suburb * 0.55, m.tunnel * 0.4) * (1 - m.station * 0.9)
      out.sweep.copy(tone).multiplyScalar(Math.cos(u * Math.PI * 0.5) ** 1.5 * lamps)
      // What moves back outside slides forward in here.
      out.centre = 0.25 - u * 2.9
      if (m.bridge > 0.5) out.lamp.set(0, 2.5, -3.7); else out.lamp.set(u * 9, 4.6, out.behind ? 10 : -12)
      // On the bridge there is one cold lamp to every second girder. You only notice when the car goes dark.
      const beam = ((((rail.travel + 6) % 24) / 24) * 2 - 1), dark = 1 - rail.power
      const cold = Math.exp(-((beam * 2.6) ** 2)) * m.bridge * (0.12 + dark * 0.9), dusk = dark * m.bridge
      if (m.bridge > 0.5) out.lamp.x = clamp(beam * 1.5, -1, 1) * 5
      spill.setRGB(0.055 + cold * 0.75 + dusk * 0.1, 0.06 + cold * 0.95 + dusk * 0.1, 0.085 + cold * 1.25 + dusk * 0.14).multiplyScalar(1 - m.tunnel * 0.9)
      spill.r += m.station * 0.75; spill.g += m.station * 0.92; spill.b += m.station * 0.95

      if (out.behind) spill.multiplyScalar(0.2)
      if (!open || st.frame < 2) return
      camera.updateMatrixWorld()
      eye.position.copy(camera.position)
      eye.quaternion.copy(camera.quaternion)
      eye.projectionMatrix.copy(camera.projectionMatrix)
      eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
      eye.near = camera.near
      eye.far = 5000
      eye.fov = camera.fov
      eye.aspect = camera.aspect
      eye.updateProjectionMatrix()
      eye.updateMatrixWorld()
      old.target = renderer.getRenderTarget()
      renderer.setRenderTarget(target)
      renderer.render(scene, eye)
      renderer.setRenderTarget(old.target)
    },
  }
  return out
}
void sqrt
