// The other side of the street, the lane between the houses, and the city behind it. One merged building kit for
// the walls, one sheet of windows whose rooms are traced in the shader.
import * as THREE from 'three/webgpu'
import {
  Fn, If, abs, attribute, cameraPosition, color, float, floor, fract, hash, max, min, mix, mx_noise_float, normalWorld, positionLocal, positionWorld,
  select, sin, smoothstep, step, texture, textureLoad, uniform, uv, varying, vec2, vec3, vec4, ivec2,
} from 'three/tsl'
import { random } from '@core/feel'
import { block, canvas, hose, lathe, Pile, rod } from './kit.ts'
import { painted, plain } from './materials.ts'
import { STREET as S } from './plan.ts'
import { power } from './light.ts'
import type { Lamp } from './bake/bake.ts'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
export const WINDOWS = 256

export interface Window {
  id: number
  /** Middle of the pane. */
  at: THREE.Vector3
  w: number; h: number
  /** Which way it looks. */
  face: THREE.Vector3
  /** Seconds after the first light dies that this one does, and the same for coming back. */
  dies: number; wakes: number
  /** Faces our balcony squarely enough to belong to somebody. */
  good: boolean
}

export interface Street {
  walls: THREE.Group; panes: THREE.Mesh; signs: THREE.Mesh; lampHeads: THREE.Mesh
  windows: Window[]; lamps: Lamp[]
  /** Per window: mains 0..1, flame 0..1, flame x -1..1, flame height 0..1. */
  state: Float32Array; push(): void
  far: THREE.Mesh
  uLamp: { value: number }; uSign: { value: number }; uFar: { value: number }
  materials: THREE.Material[]
}

const PAINTS = ['#b98f6b', '#a9b39a', '#c2a5a0', '#8f9fae', '#c4b58c', '#b7a99a', '#9db0ac', '#b77a62', '#cbbfa6']

export async function street(uTime: any, uWind: any): Promise<Street> {
  const r = random('second cross street')
  const plaster = await painted('white_rough_plaster', '#ffffff', { depth: 0.6, world: true, scale: 0.4, normal: 0.7 })
  const wall = plaster
  // paint comes from the vertices; rain has run down it for years
  const streaks = mx_noise_float(vec3(positionWorld.x.add(positionWorld.z).mul(2.6), positionWorld.y.mul(0.22), 3)).mul(0.5).add(0.5)
  const damp = smoothstep(0.5, 0.9, streaks).mul(0.4)
  wall.colorNode = (wall.colorNode as any).mul(attribute('color', 'vec3')).mul(mix(vec3(1), vec3(0.38, 0.38, 0.36), damp))
  wall.userData.mean = '#c4c0b8'
  // the washing of the whole street in one go: free at the lower edge, each piece at its own moment
  {
    const h: any = attribute('hang', 'vec4'), k = h.z.max(0), own = h.w.mul(40)
    const slow = sin(uTime.mul(1.25).add(own)).mul(0.5).add(sin(uTime.mul(2.2).add(own.mul(1.7))).mul(0.3)).add(0.45)
    const off = k.mul(k).mul(0.6).add(k.mul(0.4)).mul((uWind as any).mul(0.8).add(0.12)).mul(slow.add(sin(uTime.mul(4.3).add(own.mul(3)).add(positionLocal.x.add(positionLocal.z).mul(6))).mul(0.16))).mul(0.42)
    wall.positionNode = (positionLocal as any).add(vec3(h.x.mul(off), off.abs().mul(0.3), h.y.mul(off)))
  }
  const iron = plain('#2c2f2e', 0.7)
  const metal = plain('#8d8f8c', 0.6)
  const tank = plain('#121314', 0.6)
  const dark = plain('#141312', 0.9)
  const shutter = plain('#5f6d72', 0.6)
  const leaf = plain('#1f2f1c', 0.9)
  const road = await painted('asphalt_04', '#55534f', { depth: 0.9, world: true, roughness: 0.8 })
  const materials: THREE.Material[] = [wall, iron, metal, tank, dark, shutter, leaf, road]

  const p = new Pile('street', true)
  const windows: Window[] = []
  const quads: { at: THREE.Vector3; w: number; h: number; ry: number; id: number; kind: number }[] = []
  const signs: { at: THREE.Vector3; w: number; h: number; ry: number; k: number }[] = []
  const addWindow = (at: THREE.Vector3, w: number, h: number, ry: number, kind: number, good: boolean) => {
    const id = windows.length
    if (id >= WINDOWS) return
    windows.push({ id, at, w, h, face: V(Math.sin(ry), 0, Math.cos(ry)), dies: 0, wakes: 0, good })
    quads.push({ at, w, h, ry, id, kind })
  }

  // what spills out of doors: shops onto the road, rooms onto their balconies
  const glow: Lamp[] = []
  // --- one house: ground floor of shops, then flats with a balcony or a window each
  function house(x0: number, x1: number, z: number, floors: number, ry: number, paint: string, opts: { shops?: boolean; near?: boolean } = {}) {
    const w = x1 - x0, F = 3.05, G = 3.4
    const top = S.y + G + floors * F
    const depth = 9
    const turn = new THREE.Matrix4().makeRotationY(ry).setPosition((x0 + x1) / 2, 0, z)
    const c = new THREE.Color(paint)
    const trim = c.clone().lerp(new THREE.Color('#d8d2c4'), 0.55)
    const put = (mat: THREE.Material, g: THREE.BufferGeometry, x: number, y: number, zz: number, t: THREE.Color = c, a = 0, b = 0, d = 0) => {
      if (a || b || d) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(b, a, d, 'YXZ')))
      g.translate(x, y, zz)
      g.applyMatrix4(turn)
      p.add(mat, g, 0, 0, 0, 0, 0, 0, t)
    }
    const spot = (x: number, y: number, zz: number) => V(x, y, zz).applyMatrix4(turn)
    const flats = Math.max(1, Math.round(w / 4.2))
    const fw = w / flats
    // facade as strips around the openings, so windows are really holes with depth
    const pierce: [number, number, number, number][] = []
    for (let f = 0; f < floors; f++) for (let k = 0; k < flats; k++) {
      const cx = -w / 2 + (k + 0.5) * fw, y = S.y + G + f * F
      const style = (f * 7 + k * 3 + Math.floor(r() * 2)) % 3
      const flip = r.chance(0.5) ? 1 : -1
      // the big opening: a door to the balcony
      const dx = cx + flip * fw * 0.2, wx = cx - flip * fw * 0.26
      pierce.push([dx, y + 1.08, 1.0, 2.1], [wx, y + 1.5, 1.05, 1.15])
      addWindow(spot(dx, y + 1.08, -0.1), 1.0, 2.1, ry, 1, !!opts.near)
      if (r.chance(0.6)) glow.push({ at: spot(dx, y + 1.5, 0.45), power: -0.55 })
      if (r.chance(0.86)) addWindow(spot(wx, y + 1.5, -0.1), 1.05, 1.15, ry, 0, !!opts.near && r.chance(0.65))
      else put(wall, block(1.05, 1.15, 0.05, 0.004, 0.6), wx, y + 1.5, -0.08, trim)
      // sunshade and sill
      put(wall, block(1.35, 0.07, 0.5, 0.008, 0.35), wx, y + 2.16, 0.24, trim)
      put(wall, block(1.2, 0.05, 0.12, 0.006, 0.4), wx, y + 0.9, 0.05, trim)
      // window grille
      const bars = new THREE.BoxGeometry(0.012, 1.15, 0.012)
      for (let i = 0; i < 7; i++) put(iron, bars.clone(), wx - 0.45 + i * 0.15, y + 1.5, 0.0)
      for (const h of [-0.3, 0.05, 0.4]) put(iron, new THREE.BoxGeometry(1.05, 0.014, 0.014), wx, y + 1.5 + h, 0.0)
      // the balcony itself
      const bw = fw * 0.62, bx = cx + flip * fw * 0.14, bd = 0.95
      put(wall, block(bw, 0.12, bd, 0.008, 0.35), bx, y - 0.06, bd / 2, trim)
      if (style === 0) { put(wall, block(bw, 0.85, 0.09, 0.008, 0.35), bx, y + 0.42, bd - 0.05, c); for (const s of [-1, 1]) put(wall, block(0.09, 0.85, bd, 0.008, 0.35), bx + s * (bw / 2 - 0.045), y + 0.42, bd / 2, c) }
      else {
        put(iron, new THREE.BoxGeometry(bw, 0.035, 0.035), bx, y + 0.95, bd - 0.04)
        if (style === 1) put(iron, new THREE.BoxGeometry(bw, 0.02, 0.02), bx, y + 0.12, bd - 0.04)
        const n = Math.round(bw / 0.13)
        for (let i = 0; i <= n; i++) put(iron, new THREE.BoxGeometry(0.013, 0.92, 0.013), bx - bw / 2 + (bw * i) / n, y + 0.48, bd - 0.04)
        for (const s of [-1, 1]) { put(iron, new THREE.BoxGeometry(0.035, 0.035, bd), bx + s * bw / 2, y + 0.95, bd / 2); for (let i = 1; i < 6; i++) put(iron, new THREE.BoxGeometry(0.013, 0.92, 0.013), bx + s * bw / 2, y + 0.48, (bd * i) / 6) }
      }
      // somebody's evidence
      if (r.chance(0.55)) {
        put(iron, new THREE.BoxGeometry(bw, 0.008, 0.008), bx, y + 2.05, bd - 0.12)
        const n = r.int(2, 4)
        for (let i = 0; i < n; i++) {
          const cw = r.range(0.28, 0.6), ch = r.range(0.45, 0.95)
          const g = new THREE.PlaneGeometry(cw, ch, 5, 5)
          const q = g.attributes.position
          for (let j = 0; j < q.count; j++) q.setZ(j, 0.04 * Math.sin(q.getX(j) * 18 + i) * (0.5 - q.getY(j) / ch))
          g.computeVertexNormals()
          const back = g.clone(); back.index!.array.reverse(); const bn = back.attributes.normal; for (let j = 0; j < bn.count; j++) bn.setXYZ(j, -bn.getX(j), -bn.getY(j), -bn.getZ(j))
          const hang = new Int8Array(q.count * 4), own = ((windows.length * 37 + i * 53) % 127)
          for (let j = 0; j < q.count; j++) hang.set([Math.round(Math.sin(ry) * 127), Math.round(Math.cos(ry) * 127), Math.round((0.5 - q.getY(j) / ch) * 127), own], j * 4)
          for (const s of [g, back]) s.setAttribute('hang', new THREE.BufferAttribute(hang.slice(), 4, true))
          const t = new THREE.Color().setHSL(r(), r.range(0.2, 0.6), r.range(0.3, 0.6))
          const x = bx - bw / 2 + (bw * (i + 0.5)) / n
          put(wall, g, x, y + 2.05 - ch / 2, bd - 0.12, t); put(wall, back, x, y + 2.05 - ch / 2, bd - 0.121, t)
        }
      }
      if (r.chance(0.4)) for (let i = 0; i < r.int(1, 4); i++) {
        const x = bx - bw * 0.35 + i * 0.32
        put(metal, lathe([[0, 0], [0.08, 0], [0.11, 0.2], [0.1, 0.2]], 8), x, y, bd - 0.25, new THREE.Color('#8a4b33'))
        for (let j = 0; j < 9; j++) { const g = new THREE.PlaneGeometry(0.07, r.range(0.3, 0.6)); g.translate(0, 0.18, 0); put(leaf, g, x, y + 0.2, bd - 0.25, new THREE.Color(1, 1, 1), r() * 6.28, r.range(-0.6, 0.6), 0) }
      }
      if (r.chance(0.3)) { put(metal, block(0.78, 0.54, 0.28, 0.02, 0.3), wx, y + 0.5, 0.22); put(dark, lathe([[0, 0], [0.2, 0], [0.2, 0.01], [0, 0.01]], 14), wx - 0.12, y + 0.5, 0.365, c, 0, Math.PI / 2) }
    }
    // the wall between: rows and columns left over from the holes
    const y0 = S.y + G
    for (let f = 0; f < floors; f++) {
      const row = pierce.filter((q) => Math.floor((q[1] - y0) / F) === f).sort((a, b) => a[0] - b[0])
      let x = -w / 2
      const y = y0 + f * F
      const strip = (a: number, b: number, lo: number, hi: number) => { if (b - a > 0.01 && hi - lo > 0.01) put(wall, block(b - a, hi - lo, 0.24, 0, 0.5), (a + b) / 2, (lo + hi) / 2, -0.12) }
      for (const [cx, cy, ww, hh] of row) { strip(x, cx - ww / 2, y, y + F); strip(cx - ww / 2, cx + ww / 2, y, cy - hh / 2); strip(cx - ww / 2, cx + ww / 2, cy + hh / 2, y + F); x = cx + ww / 2 }
      strip(x, w / 2, y, y + F)
      put(wall, block(w + 0.02, 0.09, 0.05, 0.006, 0.6), 0, y + F - 0.05, 0.015, trim)
    }
    // sides, back and roof
    for (const s of [-1, 1]) put(wall, block(0.2, top - S.y, depth, 0, 1.1), s * (w / 2 - 0.1), (top + S.y) / 2, -depth / 2 - 0.24)
    put(wall, block(w, 0.2, depth, 0, 1.6), 0, top, -depth / 2)
    put(wall, block(w + 0.06, 0.95, 0.14, 0.012, 0.5), 0, top + 0.45, -0.05, trim)
    for (const s of [-1, 1]) put(wall, block(0.14, 0.95, depth, 0.012, 0.9), s * (w / 2 - 0.05), top + 0.45, -depth / 2, trim)
    // roof life: stair head, water tanks, dish, rods left for a floor never built
    const sx = r.range(-w * 0.25, w * 0.25)
    put(wall, block(2.6, 2.3, 2.8, 0.01, 0.8), sx, top + 1.2, -4.6)
    put(wall, block(3.0, 0.12, 3.2, 0.01, 0.8), sx, top + 2.4, -4.6, trim)
    for (let i = 0; i < r.int(1, 2); i++) {
      const tr = r.range(0.5, 0.68)
      const g = lathe([[0, 0], [tr, 0], [tr, 0.28], [tr * 0.97, 0.3], [tr, 0.32], [tr, 0.62], [tr * 0.97, 0.64], [tr, 0.66], [tr, 0.95], [tr * 0.7, 1.12], [0.24, 1.2], [0.24, 1.3], [0, 1.32]], 20)
      put(tank, g, i ? -sx * 0.9 + 0.4 : sx + r.range(-0.4, 0.4), i ? top + 0.7 : top + 2.46, i ? -2.6 : -4.6)
      if (i) for (const a of [-1, 1]) for (const b of [-1, 1]) put(wall, block(0.2, 0.7, 0.2, 0, 0.4), -sx * 0.9 + 0.4 + a * 0.4, top + 0.35, -2.6 + b * 0.4)
    }
    for (let i = 0; i < 4; i++) { const x = -w / 2 + 0.3 + (i % 2) * (w - 0.6), zz = i < 2 ? -0.4 : -3.6; for (let j = 0; j < 3; j++) put(iron, new THREE.CylinderGeometry(0.009, 0.009, r.range(0.7, 1.4), 5), x + j * 0.09 - 0.09, top + 1.3, zz) }
    if (r.chance(0.8)) {
      const x = r.range(-w * 0.4, w * 0.4)
      put(metal, new THREE.CylinderGeometry(0.02, 0.02, 1.0, 6), x, top + 1.2, -0.6)
      const dish = lathe([[0, 0], [0.12, 0.012], [0.24, 0.05], [0.33, 0.1]], 18)
      put(metal, dish, x, top + 1.7, -0.6, c, 0.6, 0.9)
    } else { const x = r.range(-w * 0.4, w * 0.4); put(iron, new THREE.CylinderGeometry(0.014, 0.014, 3, 5), x, top + 2.2, -1); for (let i = 0; i < 6; i++) put(iron, new THREE.BoxGeometry(1 - i * 0.09, 0.012, 0.012), x, top + 3.6, -1 + i * 0.0 + 0.01 * i, c, 0.4) }
    // drain pipes
    for (const s of [-1, 1]) put(metal, rod(V(0, S.y, 0), V(0, top, 0), 0.05, 7, 1), s * (w / 2 - 0.18), 0, 0.06, new THREE.Color('#7d7a70'))
    // ground floor
    if (opts.shops) {
      const n = Math.max(1, Math.round(w / 3.4)), sw = w / n
      put(wall, block(w, 0.7, 0.24, 0, 0.5), 0, S.y + G - 0.35, -0.12)
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (i + 0.5) * sw
        for (const s of [-1, 1]) put(wall, block(0.24, G - 0.7, 0.3, 0, 0.5), x + s * (sw / 2 - 0.12), S.y + (G - 0.7) / 2, -0.1)
        const open = r.chance(0.55)
        if (open) { addWindow(spot(x, S.y + 1.35, -0.2), sw - 0.5, 2.6, ry, 2, false); glow.push({ at: spot(x, S.y + 2.0, 0.9), power: -5 }) }
        else for (let j = 0; j < 20; j++) put(shutter, block(sw - 0.5, 0.115, 0.05, 0.02, 0.8), x, S.y + 0.1 + j * 0.13, -0.1)
        put(metal, block(sw - 0.3, 0.05, 1.1, 0.006, 0.5), x, S.y + G - 0.68, 0.5, c, 0, 0.16)
        signs.push({ at: spot(x, S.y + G - 0.28, 0.04), w: sw - 0.4, h: 0.62, ry, k: signs.length })
        put(wall, block(sw, 0.35, 0.9, 0.01, 0.5), x, S.y + 0.1, 0.4, trim)
      }
    } else put(wall, block(w, G, 0.24, 0, 0.6), 0, S.y + G / 2, -0.12)
  }

  // --- the row across: tall and short, never in line. The gap is the lane.
  const lane = S.lane
  const L: [number, number, number, number][] = [[-38, -30, 0.5, 4], [-30, -22.4, -0.2, 3], [-22.4, -14, 0.3, 5], [-14, -6.4, -0.4, 4], [-6.4, lane[0], 0.1, 4], [lane[1], 14.2, 0, 3], [14.2, 22.4, 0.5, 5], [22.4, 30.4, -0.3, 4], [30.4, 38, 0.2, 4]]
  L.forEach(([a, b, dz, f], i) => house(a, b, S.far + dz, f, 0, PAINTS[i % PAINTS.length], { shops: true, near: a > -24 && b < 24 }))
  // the lane going away from us: houses facing each other across it, then one that closes the view
  let z = S.far - 9.6
  for (let i = 0; i < 4; i++) {
    const w = r.range(7.4, 9.4)
    house(lane[0] - 0.4 - w / 2, lane[0] - 0.4 + w / 2, z - w / 2, r.int(2, 4), Math.PI / 2, PAINTS[(i * 2 + 3) % 9], { near: i < 2 })
    const w2 = r.range(7.4, 9.4)
    house(lane[1] + 0.5 - w2 / 2, lane[1] + 0.5 + w2 / 2, z - w2 / 2, r.int(2, 4), -Math.PI / 2, PAINTS[(i * 2 + 6) % 9], { near: i < 2 })
    z -= Math.max(w, w2) + 0.2
  }
  house(-3, 11, z - 9, 4, 0, PAINTS[2], { near: false })

  // --- road, kerbs, the lane, poles and their terrible wiring
  const white = new THREE.Color(1, 1, 1)
  p.add(road, block(90, 0.3, 11.6, 0, 1.5), 0, S.y - 0.15, (S.near + S.far) / 2 + 0.4, 0, 0, 0, white)
  p.add(road, block(lane[1] - lane[0] + 1, 0.3, 46, 0, 1.5), (lane[0] + lane[1]) / 2, S.y - 0.16, S.far - 23, 0, 0, 0, white)
  p.add(wall, block(90, 0.16, 1.4, 0.01, 1.2), 0, S.y + 0.06, S.near + 0.9, 0, 0, 0, new THREE.Color('#8b8578'))
  const lamps: Lamp[] = []
  const heads: THREE.BufferGeometry[] = []
  const pole = (x: number, zz: number, arm: number, lit: boolean, along = 0) => {
    p.add(metal, rod(V(x, S.y, zz), V(x, S.y + 7.6, zz), 0.075, 9, 0.9), 0, 0, 0, 0, 0, 0, white)
    if (lit) {
      const e = V(x + Math.sin(along) * arm, S.y + 7.75, zz + Math.cos(along) * arm)
      p.add(metal, hose([V(x, S.y + 7.0, zz), V(x + (e.x - x) * 0.3, S.y + 7.6, zz + (e.z - zz) * 0.3), e], 0.03, 10, 6), 0, 0, 0, 0, 0, 0, white)
      p.add(metal, block(0.24, 0.1, 0.62, 0.04, 0.2), e.x, e.y + 0.03, e.z, along, 0, 0, white)
      const g = new THREE.SphereGeometry(0.1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
      g.scale(0.9, 0.7, 2.2); g.rotateY(along); g.translate(e.x, e.y - 0.015, e.z)
      heads.push(g)
      lamps.push({ at: V(e.x, e.y - 0.12, e.z), power: 9 })
    }
    for (const h of [6.2, 6.6]) p.add(metal, block(1.3, 0.07, 0.07, 0.004, 0.5), x, S.y + h, zz, along, 0, 0, white)
  }
  const line: [number, number, boolean][] = [[-31, 1, true], [-19, 1, true], [-8.2, 1, true], [0.6, 1, false], [8.4, 1, true], [19.5, 1, true], [30, 1, true]]
  for (const [x, k, lit] of line) pole(x, S.far + 1.5 * k, 1.7, lit)
  pole(lane[0] + 0.5, S.far - 17, 1.4, true, Math.PI / 2)
  pole(lane[1] - 0.5, S.far - 36, 1.4, true, -Math.PI / 2)
  lamps.push(...glow)
  // wires: along the row, over the street, and a knot at every pole
  const wire = (a: THREE.Vector3, b: THREE.Vector3, sag: number, rr = 0.011) => {
    const m = a.clone().lerp(b, 0.5); m.y -= sag
    const q1 = a.clone().lerp(b, 0.25); q1.y -= sag * 0.75
    const q3 = a.clone().lerp(b, 0.75); q3.y -= sag * 0.75
    p.add(dark, hose([a, q1, m, q3, b], rr, 14, 4), 0, 0, 0, 0, 0, 0, white)
  }
  for (let i = 0; i < line.length - 1; i++) for (let k = 0; k < 6; k++) {
    const h = S.y + 6.2 + (k % 2) * 0.4 + 0.05
    wire(V(line[i][0] - 0.5 + k * 0.2, h, S.far + 1.5), V(line[i + 1][0] - 0.5 + k * 0.2, h, S.far + 1.5), 0.45 + (k % 3) * 0.16)
  }
  const cross: [number, number, number, number, number][] = [[0.6, 0, -5.5, 2.4, 0.9], [0.6, 0, 7.8, 3.2, 0.8], [-8.2, 0, -7, 1.2, 0.9], [8.4, 0, 9, 0.6, 1], [-8.2, 0, -12, 4.2, 0.7], [0.6, 0, 3.1, 5.4, 0.7]]
  for (const [x, , tx, ty, sag] of cross) wire(V(x, S.y + 6.6, S.far + 1.5), V(tx, ty, S.near + 1.7), sag, 0.009)
  // the transformer everybody will swear at
  p.add(metal, block(1.1, 1.3, 0.8, 0.02, 0.4), 0.6, S.y + 3.9, S.far + 1.5, 0, 0, 0, new THREE.Color('#6d7674'))
  for (let i = 0; i < 7; i++) p.add(metal, block(0.05, 1.0, 0.2, 0.01, 0.4), 0.14 + i * 0.15, S.y + 3.85, S.far + 2.0, 0, 0, 0, new THREE.Color('#5d6664'))
  for (let i = 0; i < 3; i++) p.add(plain('#5b2e22', 0.3), lathe([[0, 0], [0.05, 0], [0.06, 0.04], [0.04, 0.06], [0.055, 0.1], [0.035, 0.12], [0.05, 0.16], [0.02, 0.2], [0, 0.22]], 10), 0.3 + i * 0.3, S.y + 4.55, S.far + 1.5, 0, 0, 0, white)
  p.add(metal, rod(V(1.7, S.y, S.far + 1.5), V(1.7, S.y + 7.2, S.far + 1.5), 0.075, 9, 0.9), 0, 0, 0, 0, 0, 0, white)
  p.add(metal, block(1.6, 0.1, 0.7, 0.01, 0.4), 1.0, S.y + 3.2, S.far + 1.5, 0, 0, 0, white)

  // --- when each light goes: three phases, each running away down the street
  for (const w of windows) {
    const h = Math.floor((w.at.x + 60) / 7.7)
    const phase = h % 3
    const deep = Math.max(0, S.far - w.at.z)
    w.dies = 0.32 + phase * 0.3 + Math.abs(w.at.x - 2) * 0.012 + deep * 0.014 + r() * 0.09
    w.wakes = (2 - phase) * 0.34 + (1.1 - Math.min(1, Math.abs(w.at.x) / 40)) * 0.5 + r() * 0.25
  }

  // --- panes
  const state = new Float32Array(WINDOWS * 4)
  const tex = new THREE.DataTexture(state, WINDOWS, 1, THREE.RGBAFormat, THREE.FloatType)
  tex.needsUpdate = true
  const panes = paneMesh(quads, tex)
  // --- signboards
  const uSign = uniform(0)
  const board = signMesh(signs, uSign)
  const uLamp = uniform(0)
  const bulb = new THREE.MeshBasicNodeMaterial()
  bulb.colorNode = mix(color('#3b3226').mul(0.004), color('#ffa64a').mul(16), uLamp)
  const lampHeads = new THREE.Mesh(join(heads), bulb)
  lampHeads.name = 'lampheads'
  const uFar = uniform(0)
  return { walls: p.done(), panes, signs: board, lampHeads, windows, lamps, state, push() { tex.needsUpdate = true }, far: skyline(uFar), uLamp, uSign, uFar, materials }
}

function join(list: THREE.BufferGeometry[]) {
  const q = new Pile('x')
  const m = new THREE.Material()
  for (const g of list) q.add(m, g)
  return (q.done().children[0] as THREE.Mesh).geometry
}

/**
 * Behind every pane is a room: the ray goes in, meets a wall, a floor, a cupboard or a curtain, and that is what
 * you see. Lit by a tube on the ceiling, or by one flame that really is where its owner put it.
 */
/** How bright a flame itself looks across the street; the eye's doing, so it is set from there. */
export const uSpark = uniform(0.1)
/** And the room around it. */
export const uKeen = uniform(1)

function paneMesh(quads: { at: THREE.Vector3; w: number; h: number; ry: number; id: number; kind: number }[], tex: THREE.DataTexture) {
  const n = quads.length
  const pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), uvs = new Float32Array(n * 8), info = new Float32Array(n * 16), side = new Float32Array(n * 12)
  const idx: number[] = []
  quads.forEach((q, i) => {
    const rx = Math.cos(q.ry), rz = -Math.sin(q.ry)
    ;[[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => {
      const o = i * 4 + k
      pos.set([q.at.x + (rx * a * q.w) / 2, q.at.y + (b * q.h) / 2, q.at.z + (rz * a * q.w) / 2], o * 3)
      nor.set([Math.sin(q.ry), 0, Math.cos(q.ry)], o * 3)
      side.set([rx, 0, rz], o * 3)
      uvs.set([(a * q.w) / 2, (b * q.h) / 2], o * 2)
      info.set([q.id, q.kind, q.w, q.h], o * 4)
    })
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  g.setAttribute('info', new THREE.BufferAttribute(info, 4)); g.setAttribute('side', new THREE.BufferAttribute(side, 3))
  g.setIndex(idx)
  const m = new THREE.MeshBasicNodeMaterial()
  m.colorNode = Fn(() => {
    const inf: any = varying(attribute('info', 'vec4'))
    const right: any = varying(attribute('side', 'vec3'))
    const id = floor(inf.x.add(0.5)).toVar()
    const kind = inf.y
    const st: any = textureLoad(tex, ivec2(id.toInt(), 0)).toVar()
    const h = (k: number) => hash(id.add(k * 37.7 + 3.1))
    const at: any = uv().toVar()
    // local frame: x along the wall, y up, z into the room
    const eye = positionWorld.sub(cameraPosition).normalize()
    const d: any = vec3(eye.dot(right), eye.y, eye.dot(normalWorld).negate()).toVar()
    d.assign(select(abs(d).lessThan(1e-4), vec3(1e-4), d))
    const half = inf.zw.mul(0.5)
    const shop = kind.greaterThan(1.5)
    // the room is wider than its window and the floor is a metre below the sill
    const wide = select(shop, half.x, half.x.add(0.5).add(h(1).mul(1.1)))
    const lo = select(kind.greaterThan(0.5), half.y.negate(), half.y.negate().sub(0.92))
    const hi = half.y.add(select(shop, float(0.1), float(0.66)))
    const deep = select(shop, float(2.6), h(2).mul(1.6).add(2.6))
    const shift = h(3).sub(0.5).mul(wide.sub(half.x)).mul(1.4)
    const o: any = vec3(at.x.sub(shift), at.y, 0)
    const tx = select(d.x.greaterThan(0), wide.sub(o.x), wide.negate().sub(o.x)).div(d.x)
    const ty = select(d.y.greaterThan(0), hi.sub(o.y), lo.sub(o.y)).div(d.y)
    const tz = deep.div(d.z)
    const t: any = min(tx, min(ty, tz)).toVar()
    const hue = h(4)
    const paint = mix(mix(color('#7fae9c'), color('#d6b98a'), step(0.33, hue)), mix(color('#9db7c9'), color('#c99a92'), step(0.8, hue)), step(0.6, hue))
    const hit: any = o.add(d.mul(t)).toVar()
    const albedo: any = paint.toVar()
    const nrm: any = vec3(0, 0, -1).toVar()
    If(ty.lessThanEqual(t.add(1e-4)), () => { nrm.assign(vec3(0, select(d.y.greaterThan(0), -1, 1), 0)); albedo.assign(select(d.y.greaterThan(0), color('#d9d8cf'), color('#8a7a66'))) })
      .ElseIf(tx.lessThanEqual(t.add(1e-4)), () => { nrm.assign(vec3(select(d.x.greaterThan(0), -1, 1), 0, 0)) })
      .Else(() => {
        // things against the far wall: a cupboard, pictures, or shelves in a shop
        const q = vec2(hit.x, hit.y.sub(lo))
        const c = h(5).sub(0.5).mul(wide)
        const cup = step(abs(q.x.sub(c)), 0.55).mul(step(q.y, h(6).mul(0.7).add(1.3)))
        albedo.assign(mix(albedo, mix(color('#5a3b26'), color('#77706a'), step(0.6, h(7))), cup))
        const pic = step(abs(q.x.add(c.mul(1.1)).add(0.4)), 0.28).mul(step(abs(q.y.sub(1.75)), 0.2)).mul(cup.oneMinus())
        albedo.assign(mix(albedo, mix(color('#2c3b46'), color('#c7a14e'), h(8)), pic))
        const shelf = step(0.16, fract(q.y.mul(2.4)))
        const goods = hash(floor(q.x.mul(7)).add(floor(q.y.mul(2.4)).mul(31)).add(id))
        albedo.assign(mix(albedo, mix(color('#3a2f26'), mix(mix(color('#a33d2a'), color('#d8b04a'), step(0.4, goods)), color('#c9cfc4'), step(0.7, goods)), shelf), select(shop, 1.0, 0.0)))
      })
    // a head-high thing in the middle of the room: a bed, a table, a chair back
    const bz = deep.mul(0.55), bh = lo.add(h(9).mul(0.35).add(0.45))
    const tb = bz.div(d.z)
    const b2: any = o.add(d.mul(tb))
    const lump = step(b2.y, bh).mul(step(abs(b2.x.sub(h(10).sub(0.5).mul(wide))), h(11).mul(0.5).add(0.5))).mul(step(tb, t)).mul(select(shop, 0.0, 1.0))
    albedo.assign(mix(albedo, mix(color('#6a4a34'), color('#5c6f86'), h(12)).mul(0.8), lump))
    hit.assign(mix(hit, b2, lump))
    nrm.assign(mix(nrm, vec3(0, 0, -1), lump))
    // light: a tube high on one wall, warm or cool, or a television in the dark of it
    const lampAt = vec3(select(h(13).greaterThan(0.5), wide.sub(0.1), wide.sub(0.1).negate()), hi.sub(0.45), deep.mul(0.5))
    const toLamp = lampAt.sub(hit)
    const fall = float(1.5).div(toLamp.dot(toLamp).add(0.9)).mul(toLamp.normalize().dot(nrm).mul(0.5).add(0.5)).add(0.2)
    const warm = step(0.62, h(14))
    const tone = mix(mix(color('#dff1ff'), color('#e8fff0'), step(0.3, h(14))), color('#ffb765'), warm)
    const strength = mix(0.55, 1.35, h(15)).mul(select(shop, 1.5, 1.0))
    const mains: any = albedo.mul(tone).mul(fall).mul(strength).mul(st.x)
    // the flame, wherever the person holding it is
    const close: any = select(st.w.greaterThan(1.5), st.w.sub(2), st.w)
    const f: any = vec3(st.z.mul(half.x).sub(shift), mix(lo.add(1.12), half.y.mul(-0.12), close), mix(1.5, 0.3, close)).toVar()
    const toF = f.sub(hit)
    const glow = float(0.2).div(toF.dot(toF).add(0.12)).mul(toF.normalize().dot(nrm).mul(0.5).add(0.5)).add(0.018)
    const flame: any = albedo.mul(color('#ffc684')).mul(glow).mul(st.y).mul(uKeen).mul(0.16)
    // and the flame itself, a small upright spark
    const tf = f.z.div(d.z)
    const near: any = o.add(d.mul(tf)).xy.sub(f.xy)
    const spark = smoothstep(1.0, 0.0, near.mul(vec2(26, 12)).length()).mul(st.y)
    const inside: any = mains.add(flame).add((color('#ffb45a') as any).mul(spark).mul(uSpark)).toVar()
    // and whoever carries it, lit from the front: a head, shoulders, and the cloth over them
    const q: any = o.add(d.mul(f.z.add(0.24).div(d.z))).xy.sub(f.xy).sub(vec2(0.05, 0)).toVar()
    const skull = q.sub(vec2(0, 0.27)).div(vec2(0.088, 0.122)).toVar()
    const trunk = max(abs(q.x).sub(smoothstep(0.13, -0.02, q.y).mul(0.15).add(0.055)), q.y.sub(0.17))
    const isHead = smoothstep(1.05, 0.92, skull.length()), isBody = smoothstep(0.012, -0.012, trunk)
    const bulge = select(isHead.greaterThan(0.5), skull.y, q.y.mul(-1.6).clamp(-1, 1))
    const reach = float(0.2).div(q.mul(vec2(1, 0.8)).dot(q).add(0.2)).mul(bulge.negate().mul(0.45).add(0.62).max(0.08))
    const skin = mix(color('#8d5b3b'), color('#1c1410'), smoothstep(0.35, 0.6, skull.y.add(abs(skull.x).mul(0.35))))
    const worn = mix(mix(color('#b4b0a0'), color('#a3906f'), step(0.4, h(20))), color('#7f8f96'), step(0.75, h(20)))
    const there = max(isHead, isBody).mul(st.y.greaterThan(0.02).select(1, 0)).mul(st.w.greaterThan(1.5).select(0, 1)).mul(f.z.add(0.24).div(d.z).lessThan(t).select(1, 0))
    inside.assign(mix(inside, mix(worn, skin, isHead).mul(color('#ffc684').mul(reach).mul(st.y).mul(uKeen).mul(0.16).add(tone.mul(st.x).mul(0.12))), there))
    inside.addAssign((color('#ffb45a') as any).mul(spark).mul(uSpark).mul(there))
    // curtain on part of the window, thin enough to glow. Whoever holds a flame has drawn it aside to look
    const pull = h(16).mul(1.5).sub(0.35)
    const cu = at.x.div(inf.z).add(0.5)
    const cloth = step(select(h(17).greaterThan(0.5), cu, cu.oneMinus()), pull.mul(0.75).mul((st.y as any).mul(0.9).oneMinus().max(0))).mul(select(shop, 0.0, 1.0))
    const fold = sin(cu.mul(inf.z).mul(46).add(id)).mul(0.22).add(0.78)
    const cloths = mix(mix(color('#c5743a'), color('#7f9a63'), h(18)), mix(color('#b04a4a'), color('#d9cfae'), h(18)), step(0.5, h(19)))
    const seep = tone.mul(st.x).mul(0.26).mul(strength).add(color('#ff9a45').mul(st.y).mul(0.004).div(near.length().add(0.5)))
    inside.assign(mix(inside, cloths.mul(fold).mul(seep), cloth.mul(0.94)))
    // frame bars across the opening
    const bar = max(step(abs(at.x), 0.022), step(half.x.sub(0.045), abs(at.x))).max(step(half.y.sub(0.04), abs(at.y))).mul(select(shop, 0.0, 1.0))
    return vec4(inside.mul(bar.mul(0.93).oneMinus()), 1)
  })()
  const mesh = new THREE.Mesh(g, m)
  mesh.name = 'panes'
  mesh.userData.street = 0.3
  ;(m as any).userData.street = 0.3
  ;(m as any).userData.mean = '#3a3632'
  return mesh
}

const NAMES = ['LAKSHMI STORES', 'medicals', 'NEW BOMBAY TAILORS', 'xerox  lamination', 'Sweets & Bakery', 'MOBILE REPAIR', 'Hotel Saravana', 'STATIONERY', 'Ladies Tailor', 'HARDWARE', 'Tea Stall', 'KRISHNA TEXTILES', 'cycle works', 'Book Centre', 'PAINTS']
const INKS: [string, string][] = [['#a3231b', '#f4e7c8'], ['#e9ecdf', '#1f6b3a'], ['#14365c', '#f2d24a'], ['#f0c52e', '#1d1a17'], ['#b8401e', '#fff1c9'], ['#e7e4d8', '#1c4a8c']]
function signMesh(signs: { at: THREE.Vector3; w: number; h: number; ry: number; k: number }[], uSign: any) {
  const map = canvas(1024, 1024, (x, w, h) => {
    const rh = h / 15
    for (let i = 0; i < 15; i++) {
      const [bg, ink] = INKS[i % 6]
      x.fillStyle = bg; x.fillRect(0, i * rh, w, rh)
      x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'
      x.font = `700 ${i % 3 === 1 ? 44 : 40}px ${i % 2 ? 'Georgia, serif' : 'Helvetica, Arial'}`
      x.fillText(NAMES[i], w / 2, (i + 0.52) * rh, w * 0.86)
      x.strokeStyle = ink; x.lineWidth = 4; x.strokeRect(6, i * rh + 6, w - 12, rh - 12)
    }
  })
  const n = signs.length
  const pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), uvs = new Float32Array(n * 8), on = new Float32Array(n * 4)
  const idx: number[] = []
  signs.forEach((s, i) => {
    const rx = Math.cos(s.ry), rz = -Math.sin(s.ry), row = s.k % 15
    ;[[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => {
      const o = i * 4 + k
      pos.set([s.at.x + (rx * a * s.w) / 2, s.at.y + (b * s.h) / 2, s.at.z + (rz * a * s.w) / 2], o * 3)
      nor.set([Math.sin(s.ry), 0, Math.cos(s.ry)], o * 3)
      uvs.set([(a + 1) / 2, 1 - (row + (1 - b) / 2) / 15], o * 2)
      on[o] = (i * 7) % 5 < 3 ? 1 : 0.12
    })
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); g.setAttribute('on', new THREE.BufferAttribute(on, 1))
  g.setIndex(idx)
  const m = plain('#8d877b', 0.6)
  m.map = map
  m.emissiveNode = texture(map, uv()).rgb.mul(attribute('on', 'float')).mul(uSign).mul(0.9)
  m.userData.street = 0.18
  m.userData.mean = '#8a7050'
  const mesh = new THREE.Mesh(g, m)
  mesh.name = 'signs'
  return mesh
}

/** The city past our street: roofs and pinpricks of light that fail block by block, further and further out. */
function skyline(uFar: any) {
  const r = random(41)
  const q = new Pile('far')
  const m = new THREE.MeshBasicNodeMaterial()
  for (let i = 0; i < 150; i++) {
    const a = r.range(-1.5, 1.5) + Math.PI
    const d = r.range(75, 280)
    const w = r.range(8, 22), h = r.range(9, 17) + (r.chance(0.16) ? r.range(6, 22) : 0)
    q.add(m, new THREE.BoxGeometry(w, h, r.range(8, 16)), Math.sin(a) * d, S.y + h / 2, Math.cos(a) * d - 6, r.range(-0.4, 0.4))
    if (r.chance(0.6)) q.add(m, new THREE.BoxGeometry(2.4, 2.4, 2.4), Math.sin(a) * d + r.range(-3, 3), S.y + h + 1.2, Math.cos(a) * d - 6)
  }
  m.colorNode = Fn(() => {
    const p: any = positionWorld
    const n = normalWorld.abs()
    const across = n.x.greaterThan(n.z).select(p.z, p.x)
    const cell = floor(vec2(across.div(2.7), p.y.div(3.05)))
    const f = fract(vec2(across.div(2.7), p.y.div(3.05)))
    const dist = p.xz.length()
    const rnd = hash(cell.x.add(cell.y.mul(57)).add(floor(dist.div(11)).mul(131)))
    const pane = step(abs(f.x.sub(0.5)), 0.2).mul(step(abs(f.y.sub(0.5)), 0.22)).mul(n.y.lessThan(0.5).select(1, 0))
    // uFar runs 0 (all lit) to 1 (all dark), nearest blocks first
    const alive = smoothstep(uFar.mul(1.25), uFar.mul(1.25).sub(0.04), dist.div(300).add(hash(floor(dist.div(16))).mul(0.12))).oneMinus()
    const lit = step(0.5, rnd).mul(pane).mul(alive)
    const tone = mix(color('#dcefff'), color('#ffb868'), step(0.72, rnd))
    const haze = smoothstep(60, 300, dist)
    return tone.mul(lit).mul(mix(0.5, 0.2, haze)).add(vec3(0.02, 0.016, 0.012).mul(alive).mul(haze.add(0.4))).add((power.sky as any).mul(mix(0.006, 0.026, haze)).mul(n.y.mul(0.5).add(0.5)))
  })()
  const mesh = q.done().children[0] as THREE.Mesh
  mesh.name = 'far'
  mesh.castShadow = mesh.receiveShadow = false
  return mesh
}
void Fn
