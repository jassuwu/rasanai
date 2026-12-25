import * as THREE from 'three/webgpu'
import { color, float, Fn, fract, mix, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { spring, type Spring } from '@core/feel'
import { FLOORS, PANEL } from './car.ts'
import { mirrorSteel } from './steel.ts'
import type { Mirror } from './mirror.ts'
import { canvas, wear } from './textures.ts'

type N = any
const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif'

// ---------- buttons ----------

export interface Button { id: number; at: THREE.Vector3; group: THREE.Group; cap: THREE.Object3D; push: Spring; lit: Spring; glow: any; pressed: boolean }
/** ids past the floors */
export const OPEN = 100, SHUT = 101, ALARM = 102

function disc(r: number, h: number, bevel: number) {
  const p = [[0, h - 0.0009], [r * 0.55, h - 0.0005], [r - bevel, h], [r - bevel * 0.35, h - bevel * 0.3], [r, h - bevel], [r, -0.004]]
  return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 40).rotateX(Math.PI / 2)
}

function label(draw: (c: CanvasRenderingContext2D, s: number) => void) {
  return canvas(128, 128, (c) => { c.clearRect(0, 0, 128, 128); c.translate(64, 64); draw(c, 64) }, { srgb: true })
}

export function panel(m: Mirror, grain: THREE.Texture, metal: THREE.Material) {
  const root = new THREE.Group()
  root.position.set(PANEL.x, PANEL.y, 0)
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.w, PANEL.h), mirrorSteel(m, { grain, wear: wear('plate', PANEL.w, PANEL.h, false), size: [PANEL.w, PANEL.h], seed: 31, polish: 0.8, dirt: 0.8 }))
  plate.position.z = 0.0075
  // a pressed edge all round, and four screws somebody has been at
  const lip = new THREE.Shape().moveTo(-PANEL.w / 2 - 0.004, -PANEL.h / 2 - 0.004).lineTo(PANEL.w / 2 + 0.004, -PANEL.h / 2 - 0.004).lineTo(PANEL.w / 2 + 0.004, PANEL.h / 2 + 0.004).lineTo(-PANEL.w / 2 - 0.004, PANEL.h / 2 + 0.004).closePath()
  const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(lip, { depth: 0.004, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 3 }), metal)
  edge.position.z = 0.0002
  root.add(edge, plate)
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const s = new THREE.Mesh(disc(0.0042, 0.002, 0.0012), metal)
    s.position.set(x * (PANEL.w / 2 - 0.012), y * (PANEL.h / 2 - 0.012), 0.0075)
    const slot = new THREE.Mesh(new THREE.PlaneGeometry(0.006, 0.0009), new THREE.MeshBasicNodeMaterial({ color: '#0c0b0a' }))
    slot.position.z = 0.0021
    slot.rotation.z = x * 1.3 + y
    s.add(slot)
    root.add(s)
  }

  const cap = new THREE.MeshStandardNodeMaterial({ metalness: 1, roughness: 0.34, color: '#b9b5ac' })
  const socket = new THREE.MeshStandardNodeMaterial({ color: '#0b0b0c', roughness: 0.35 })
  const buttons: Button[] = []
  const add = (id: number, x: number, y: number, draw: (c: CanvasRenderingContext2D, s: number) => void, tint = '#ffb45c', small = false) => {
    const group = new THREE.Group()
    group.position.set(x, y, 0.0075)
    const r = small ? 0.0135 : 0.0185
    const ring = new THREE.Mesh(disc(r + 0.0045, 0.0022, 0.001), socket)
    const glow = uniform(0), hue = uniform(new THREE.Color(tint))
    const halo = new THREE.MeshBasicNodeMaterial()
    halo.colorNode = mix(color('#1a1712'), (hue as N).mul(7), glow)
    const light = new THREE.Mesh(new THREE.RingGeometry(r + 0.0003, r + 0.0024, 48), halo)
    light.position.z = 0.00235
    const top = new THREE.Group()
    const face = new THREE.Mesh(disc(r, 0.0052, 0.0016), cap)
    const ink = new THREE.Mesh(new THREE.PlaneGeometry(r * 1.62, r * 1.62), new THREE.MeshBasicNodeMaterial({ map: label(draw), transparent: true }))
    ;(ink.material as any).colorNode = mix(vec3(0.4, 0.375, 0.33), (hue as N).mul(2.2), glow.mul(0.65))
    ;(ink.material as any).opacityNode = texture((ink.material as any).map).a
    ink.position.z = 0.0056
    top.add(face, ink)
    group.add(ring, light, top)
    root.add(group)
    buttons.push({ id, at: new THREE.Vector3(PANEL.x + x, PANEL.y + y, 0.013), group, cap: top, push: spring(0, 14, 0.2), lit: spring(0, 7, 0), glow, pressed: false })
  }
  const text = (s: string, size = 64) => (c: CanvasRenderingContext2D) => { c.font = `500 ${size}px ${SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#17130f'; c.fillText(s, 0, 5) }
  FLOORS.forEach((f, i) => {
    const y = -0.105 + Math.floor(i / 2) * 0.064
    add(i, i % 2 ? 0.043 : -0.043, y, f.label ? text(f.label) : (c) => {
      // there was a number here once
      c.globalAlpha = 0.16
      text('8', 64)(c)
      c.globalCompositeOperation = 'destination-out'
      c.globalAlpha = 1
      c.fillRect(-30, -8, 60, 11)
      c.fillRect(2, -30, 12, 60)
    })
  })
  const tri = (c: CanvasRenderingContext2D, x: number, d: number) => { c.fillStyle = '#17130f'; c.beginPath(); c.moveTo(x, -21); c.lineTo(x, 21); c.lineTo(x + d * 25, 0); c.fill() }
  add(OPEN, -0.043, -0.182, (c) => { tri(c, -8, -1); tri(c, 8, 1) }, '#cfe3ff', true)
  add(SHUT, 0.043, -0.182, (c) => { tri(c, -34, 1); tri(c, 34, -1) }, '#cfe3ff', true)
  add(ALARM, -0.043, -0.23, (c) => {
    c.fillStyle = '#8a6a10'
    c.beginPath(); c.arc(0, -2, 19, Math.PI, 0); c.lineTo(23, 18); c.lineTo(-23, 18); c.closePath(); c.fill()
    c.beginPath(); c.arc(0, 23, 6, 0, 7); c.fill()
  }, '#ffd23c', true)

  // key switch, speaker holes, and the words nobody reads
  const key = new THREE.Mesh(disc(0.011, 0.004, 0.0016), metal)
  key.position.set(0.043, -0.23, 0.0075)
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.0022, 0.011), socket)
  hole.position.set(0.043, -0.23, 0.0118)
  hole.rotation.z = 0.12
  root.add(key, hole)
  const print = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), new THREE.MeshBasicNodeMaterial({ transparent: true, map: canvas(512, 512, (c) => {
    c.clearRect(0, 0, 512, 512)
    c.fillStyle = '#15120f'
    for (let y = 0; y < 7; y++) for (let x = 0; x < 11; x++) if (Math.hypot(x - 5, (y - 3) * 1.45) < 5.4) { c.beginPath(); c.arc(256 + (x - 5) * 17, 96 + (y - 3) * 17, 4.6, 0, 7); c.fill() }
    c.font = `500 33px ${SANS}`
    c.textAlign = 'center'
    c.fillText('8 persons   630 kg', 256, 250)
    c.font = `400 22px ${SANS}`
    c.fillStyle = '#2a251f'
    c.fillText('in case of fire use the stairs', 256, 292)
  }, { srgb: true }) }))
  print.position.set(0, 0.265, 0.0081)
  root.add(print)

  return {
    root, buttons,
    update(dt: number, calls: readonly number[], held: number, now: number) {
      for (const b of buttons) {
        const on = b.id < 100 ? calls.includes(b.id) : false
        b.lit.target = on || b.pressed || held === b.id ? 1 : 0
        b.glow.value = Math.max(0, b.lit.step(dt)) * (b.id === 4 ? 0.7 + 0.3 * Math.sin(now * 0.013) * Math.sin(now * 0.0021) : 1)
        b.push.target = b.pressed || held === b.id ? 1 : 0
        b.cap.position.z = -0.0027 * b.push.step(dt)
      }
    },
  }
}

// ---------- the numbers everybody looks at ----------

const FONT: Record<string, string[]> = {
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'], G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'], 2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'], 4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'], 6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'], '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'], '': ['.....', '.....', '.....', '.....', '.....', '.....', '..#..'],
}
const COLS = 21, ROWS = 9
export const SCREEN = { y: 2.215, w: 0.21, h: 0.09 } as const

export function indicator() {
  const data = new Uint8Array(COLS * ROWS)
  const map = new THREE.DataTexture(data, COLS, ROWS, THREE.RedFormat)
  map.minFilter = map.magFilter = THREE.NearestFilter
  map.needsUpdate = true
  const power = uniform(1)
  const mat = new THREE.MeshStandardNodeMaterial({ color: '#060505', roughness: 0.12 })
  const grid = vec2(COLS, ROWS)
  mat.emissiveNode = Fn(() => {
    const cell: N = uv().mul(grid)
    const d: N = fract(cell).sub(0.5).length()
    const on: N = texture(map, cell.floor().add(0.5).div(grid)).r
    const spot: N = smoothstep(0.46, 0.3, d)
    return (color('#ff5a1f') as N).mul(on.mul(spot).mul(7).add(spot.mul(0.012)).add(on.mul(0.25))).mul(power)
  })()
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), mat)
  let shown = ''
  return {
    glass, power,
    /** `dir` 1 up, -1 down, 0 still; light climbs the arrow while the car does. */
    show(name: string, dir: number, t: number) {
      const step = dir ? Math.floor(t * 5) % 9 : 0
      const key = `${name}|${dir}|${step}`
      if (key === shown) return
      shown = key
      data.fill(0)
      const g = FONT[name] ?? FONT['-']
      for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) if (g[y][x] === '#') data[(ROWS - 2 - y) * COLS + x + 12] = 255
      if (dir) for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
        // the arrow stays put and a brighter row runs through it, so it is an arrow at every moment
        const row = dir > 0 ? y : 6 - y
        if (Math.abs(x - 3) > (row < 4 ? row : 0)) continue
        data[(ROWS - 2 - y) * COLS + x + 2] = Math.abs(8 - step - row) < 2 ? 255 : 96
      }
      map.needsUpdate = true
    },
  }
}

// ---------- paper ----------

export function certificate() {
  const el = document.createElement('canvas')
  el.width = 768
  el.height = 1080
  const c = el.getContext('2d')!
  const map = new THREE.CanvasTexture(el)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  let last = -1
  const draw = (n: number) => {
    if (n === last) return
    last = n
    c.fillStyle = '#ded5bd'
    c.fillRect(0, 0, 768, 1080)
    const stain = c.createRadialGradient(690, 1000, 20, 690, 1000, 420)
    stain.addColorStop(0, 'rgba(150,110,50,0.4)'); stain.addColorStop(0.7, 'rgba(150,110,50,0.12)'); stain.addColorStop(1, 'rgba(150,110,50,0)')
    c.fillStyle = stain
    c.fillRect(0, 0, 768, 1080)
    c.strokeStyle = '#3d4b46'
    c.lineWidth = 5
    c.strokeRect(38, 38, 692, 1004)
    c.lineWidth = 1.5
    c.strokeRect(50, 50, 668, 980)
    c.fillStyle = '#26302d'
    c.textAlign = 'center'
    c.font = `600 47px Georgia, serif`
    c.fillText('certificate of inspection', 384, 138)
    c.font = `400 26px ${SANS}`
    c.fillText('this lift has been looked at', 384, 184)
    c.textAlign = 'left'
    const row = (y: number, a: string, b: string, typed = true) => {
      c.font = `400 28px ${SANS}`
      c.fillStyle = '#3d4b46'
      c.fillText(a, 84, y)
      c.fillRect(84, y + 14, 600, 1.5)
      c.font = typed ? `500 34px "Courier New", Courier, monospace` : `400 40px "Bradley Hand", "Segoe Print", cursive`
      c.fillStyle = typed ? '#1a1c1e' : '#1d2f6b'
      c.textAlign = 'right'
      c.fillText(b, 676, y - 1)
      c.textAlign = 'left'
    }
    row(268, 'lift', 'no. 2')
    row(332, 'rated load', '630 kg')
    row(396, 'persons', '8')
    row(460, 'inspected', '14 march 2011')
    row(524, 'by', 'r. menon', false)
    // the honest line
    c.fillStyle = 'rgba(255,250,232,0.75)'
    c.fillRect(66, 586, 636, 150)
    c.strokeStyle = '#3d4b46'
    c.strokeRect(66, 586, 636, 150)
    c.fillStyle = '#26302d'
    c.font = `500 41px ${SANS}`
    c.fillText('real people in this lift:', 88, 675)
    c.font = `700 74px "Courier New", Courier, monospace`
    c.textAlign = 'right'
    c.fillText(String(n), 676, 684)
    c.textAlign = 'left'
    c.font = `400 25px ${SANS}`
    c.fillStyle = '#3d4b46'
    c.fillText('the rest are only keeping you company.', 88, 782)
    // the stamp, a bit crooked
    c.save()
    c.translate(556, 906)
    c.rotate(-0.2)
    c.strokeStyle = 'rgba(96,40,120,0.62)'
    c.fillStyle = 'rgba(96,40,120,0.62)'
    c.lineWidth = 6
    c.beginPath(); c.arc(0, 0, 88, 0, 7); c.stroke()
    c.lineWidth = 2
    c.beginPath(); c.arc(0, 0, 74, 0, 7); c.stroke()
    c.font = `700 32px ${SANS}`
    c.textAlign = 'center'
    c.fillText('passed', 0, 2)
    c.font = `500 19px ${SANS}`
    c.fillText('mostly', 0, 30)
    c.restore()
    c.strokeStyle = '#1d2f6b'
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(96, 930)
    c.bezierCurveTo(120, 850, 150, 990, 176, 910)
    c.bezierCurveTo(200, 870, 206, 960, 236, 916)
    c.bezierCurveTo(262, 880, 300, 950, 372, 900)
    c.stroke()
    map.needsUpdate = true
  }
  draw(1)
  return { map, draw }
}

export function notice() {
  return canvas(512, 640, (c) => {
    c.fillStyle = '#e9e6da'
    c.fillRect(0, 0, 512, 640)
    const g = c.createLinearGradient(0, 0, 512, 640)
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(90,70,30,0.16)')
    c.fillStyle = g
    c.fillRect(0, 0, 512, 640)
    c.fillStyle = '#c4431f'
    c.fillRect(0, 0, 512, 96)
    c.fillStyle = '#f3eee0'
    c.font = `800 60px ${SANS}`
    c.fillText('drinks on 6', 36, 70)
    c.fillStyle = '#222'
    c.font = `500 36px ${SANS}`
    c.fillText('today, from five', 36, 168)
    c.fillText('it is somebody\u2019s birthday', 36, 218)
    c.font = `400 42px "Bradley Hand", "Segoe Print", cursive`
    c.fillStyle = '#1d2f6b'
    c.save()
    c.rotate(-0.04)
    c.fillText('whose?', 60, 340)
    c.fillStyle = '#2b2b2b'
    c.fillText('nobody knows. just come', 40, 420)
    c.fillStyle = '#8a2a4a'
    c.fillText('is there cake', 150, 520)
    c.restore()
  }, { srgb: true })
}
void float
void vec3
