// Who crossed the threshold today, and what they left. Decided by the day alone, so everybody who comes sees the same
// feet, the same wheel, at the same minute. Nobody means to step on it; a day is long and the door is narrow.
import * as THREE from 'three/webgpu'
import { Discard, Fn, abs, attribute, clamp, float, fract, max, min, mix, positionGeometry, smoothstep, step, uniform, varying, vec2, vec4 } from 'three/tsl'
import { random } from '@core/feel'
import { HALF, SIZE, vnoise } from './flour'

const RES = 1024
const MOST = 160

interface Mark {
  /** hours since the wash */
  at: number
  x: number
  z: number
  /** the way it points, radians from +x toward +z */
  turn: number
  /** 0 bare foot, 1 rubber slipper, 2 tyre */
  kind: number
  left: boolean
  /** how hard, 0..1 */
  weight: number
  /** white it carries from the last step, 0..1 */
  carries: number
  drag: number
}

export interface Wear {
  texture: THREE.Texture
  /** another day, other feet */
  use(day: number, radius: number): void
  /** draws whatever has happened by now. Cheap unless something new did. */
  step(since: number): boolean
}

const h = (clock: number) => clock - (4 + 50 / 60)

/** People walk from the street to the step and back. The street is +x, the door -x. */
function plan(day: number, radius: number): Mark[] {
  const rnd = random('feet:' + day)
  const out: Mark[] = []
  const walk = (clock: number, inward: boolean, kind: number, child = false, care = 0.5) => {
    // careful people go round the edge of it; hurried ones cut across
    const side = rnd.chance(0.5) ? 1 : -1
    const edge = radius * (care + rnd.range(-0.15, 0.25))
    const from = new THREE.Vector2(0.75, side * rnd.range(0.1, 0.75)), to = new THREE.Vector2(-0.68, -0.55 + rnd.range(-0.25, 0.25))
    const mid = new THREE.Vector2((from.x + to.x) / 2 + rnd.range(-0.1, 0.1), side * edge)
    const stride = child ? 0.27 : rnd.range(0.44, 0.56)
    const curve = new THREE.QuadraticBezierCurve(inward ? from : to, new THREE.Vector2(mid.x * 2 - (from.x + to.x) / 2, mid.y * 2 - (from.y + to.y) / 2), inward ? to : from)
    const n = Math.max(3, Math.round(curve.getLength() / stride))
    let carries = 0
    for (let i = 0; i <= n; i++) {
      const p = curve.getPointAt(i / n), t = curve.getTangentAt(Math.min(1, i / n))
      const left = i % 2 === 0
      const off = (left ? 1 : -1) * (child ? 0.05 : 0.07)
      const x = p.x + t.y * off, z = p.y - t.x * off
      const over = Math.hypot(x, z) < radius * 0.95
      out.push({ at: h(clock) + i * 0.00016, x, z, turn: Math.atan2(t.y, t.x) + (left ? -0.12 : 0.12) + rnd.range(-0.06, 0.06), kind, left, weight: rnd.range(0.6, 1) * (child ? 0.8 : 1), carries, drag: rnd.range(0.004, 0.013) })
      carries = over ? 0.75 : carries * 0.5
    }
  }
  const j = (c: number, by = 0.2) => c + rnd.range(-by, by)
  walk(j(8.75, 0.1), false, 0, false, 0.95) // out for milk
  walk(j(8.9, 0.1), true, 0, false, 1.05)
  walk(j(9.0, 0.1), false, 1, true, 0.55) // school
  walk(j(9.05, 0.1), false, 1, true, 0.7)
  walk(j(9.3, 0.1), false, 1, false, 0.8)
  if (rnd.chance(0.7)) walk(j(10.4, 0.6), true, 1, false, 0.5) // someone selling something
  if (rnd.chance(0.7)) walk(j(10.6, 0.6), false, 1, false, 0.7)
  walk(j(13.1, 0.4), true, 0, false, 0.6)
  walk(j(14.2, 0.4), false, 1, false, 0.45)
  walk(j(16.2), true, 1, true, 0.3)
  walk(j(16.25), true, 1, true, 0.4)
  walk(j(16.9), false, 0, true, 0.15) // out to play
  walk(j(18.3, 0.3), true, 0, true, 0.35)
  walk(j(18.8, 0.3), true, 1, false, 0.5)
  if (rnd.chance(0.6)) walk(j(20.3, 0.5), false, 0, false, 0.6)
  // the bicycle: wheeled out in the morning, wheeled back in the evening
  const wheel = (clock: number, z0: number, z1: number) => {
    const x0 = 0.7, x1 = -0.7, n = 30, turn = Math.atan2(z1 - z0, x1 - x0)
    for (const [dz, d] of [[0, 0], [rnd.range(0.012, 0.03), 0.0004]]) for (let i = 0; i <= n; i++) {
      const u = i / n, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u + dz + Math.sin(u * 5 + z0 * 9) * 0.012
      out.push({ at: h(clock) + d + i * 0.00002, x, z, turn: turn + Math.cos(u * 5 + z0 * 9) * -0.04, kind: 2, left: false, weight: 0.85, carries: Math.hypot(x - 0.1, z) < radius ? 0.2 : 0.1, drag: 0 })
    }
  }
  wheel(j(9.5), rnd.range(-0.1, 0.3), rnd.range(-0.35, 0.05))
  wheel(j(17.9), rnd.range(-0.3, 0.2), rnd.range(-0.3, 0.1))
  return out.sort((a, b) => a.at - b.at)
}

export function makeWear(renderer: THREE.WebGPURenderer, day: number, radius: number): Wear {
  let marks: Mark[] = []
  const uRadius = uniform(radius)
  const target = new THREE.RenderTarget(RES, RES, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false })
  target.texture.colorSpace = THREE.NoColorSpace
  target.texture.wrapS = target.texture.wrapT = THREE.ClampToEdgeWrapping

  const quad = new THREE.InstancedBufferGeometry()
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  quad.setIndex([0, 1, 2, 0, 2, 3])
  let n = 0
  const A = new Float32Array(MOST * 4), B = new Float32Array(MOST * 4), C = new Float32Array(MOST)
  const sets = [new THREE.InstancedBufferAttribute(A, 4), new THREE.InstancedBufferAttribute(B, 4), new THREE.InstancedBufferAttribute(C, 1)]
  quad.setAttribute('a', sets[0]); quad.setAttribute('b', sets[1]); quad.setAttribute('hour', sets[2])
  quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10)

  const m = new THREE.NodeMaterial()
  const a: any = attribute('a', 'vec4'), b: any = attribute('b', 'vec4')
  const c = a.z.cos(), s = a.z.sin()
  const l = (positionGeometry as any).xy.mul(0.15)
  const w = a.xy.add(vec2(l.x.mul(c).sub(l.y.mul(s)), l.x.mul(s).add(l.y.mul(c)))).div(HALF)
  m.vertexNode = vec4(w.x, w.y.negate(), 0, 1)
  const q: any = varying(l), va: any = varying(a), vb: any = varying(b), hour: any = varying(attribute('hour', 'float'))
  m.fragmentNode = Fn(() => {
    const x = q.x.toVar(), y = q.y.mul(vb.x).toVar() // +x toward the toes, +y toward the outside of the foot
    const world: any = va.xy.add(q).toVar()
    const oval = (cx: number, cy: number, rx: number, ry: number, tilt = 0) => {
      const dx = x.sub(cx), dy = y.sub(cy), ct = Math.cos(tilt), st = Math.sin(tilt)
      return float(1).sub(vec2(dx.mul(ct).add(dy.mul(st)).div(rx), dy.mul(ct).sub(dx.mul(st)).div(ry)).length())
    }
    // a bare sole: heel, outer edge, ball, five toes
    let foot: any = max(oval(-0.083, 0, 0.032, 0.026), oval(0.045, -0.002, 0.034, 0.042, 0.35))
    foot = max(foot, oval(-0.02, 0.018, 0.075, 0.016))
    for (const [tx, ty, r] of [[0.098, -0.026, 0.0145], [0.104, -0.003, 0.0095], [0.098, 0.014, 0.0088], [0.089, 0.0285, 0.0082], [0.077, 0.041, 0.0078]]) foot = max(foot, oval(tx, ty, r * 1.15, r))
    // a rubber slipper: one long outline with a worn chevron tread
    const waist: any = mix(float(0.036), float(0.044), smoothstep(-0.06, 0.06, x)).sub(smoothstep(0.03, 0.0, abs(x.add(0.02))).mul(0.006))
    const slab = float(1).sub(vec2(max(abs(x).sub(0.082), 0).div(0.042), abs(y).div(waist)).length())
    const tread = smoothstep(0.32, 0.5, abs(fract(x.mul(95).add(abs(y).mul(48))).sub(0.5)).mul(2))
    // a roadster tyre: 28 by 1 1/2, ribs down the middle and blocks at the edge
    const across = abs(q.y).div(0.0125)
    const blocks: any = mix(step(0.35, fract(across.mul(2.6))), step(0.4, fract(q.x.mul(118).add(step(0, q.y).mul(0.5)))), step(0.55, across))
    const tyre = float(1).sub(across)
    const grain = vnoise(world.mul(900)).mul(0.5).add(vnoise(world.mul(260)).mul(0.5))
    const isTyre: any = step(1.5, va.w), isShoe: any = step(0.5, va.w).mul(isTyre.oneMinus())
    const shape: any = mix(mix(foot.mul(3.4), slab.mul(6), isShoe), tyre.mul(5).mul(step(abs(q.x), 0.026)), isTyre).add(grain.sub(0.5).mul(0.55)).toVar()
    Discard(shape.lessThan(0.02))
    const inside = clamp(shape, 0, 1)
    const pattern: any = mix(mix(float(1), tread.mul(0.65).add(0.35), isShoe), blocks.mul(0.7).add(0.3), isTyre)
    const press = inside.mul(pattern).mul(vb.y).mul(grain.mul(0.5).add(0.6))
    const lift = press.mul(mix(float(0.86), float(0.7), isTyre))
    const leave = press.mul(vb.z).mul(smoothstep(0.3, 0.8, grain)).mul(vnoise(world.mul(38)).mul(0.9).add(0.15)).mul(0.8)
    const dir = vec2(va.z.cos(), va.z.sin())
    const outside: any = step(0.05, vb.z).mul(step((uRadius as any).mul(0.3), world.length()))
    return (vec4 as any)((mix as any)(lift, leave.negate(), outside), dir.x.mul(vb.w), dir.y.mul(vb.w), max(hour, 0.011))
  })()
  
  m.depthTest = m.depthWrite = false
  m.side = THREE.DoubleSide
  const mesh = new THREE.Mesh(quad, m)
  mesh.frustumCulled = false
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  let shown = -1
  const use = (d: number, r: number) => {
    marks = plan(d, r); uRadius.value = r; n = Math.min(MOST, marks.length); shown = -1
    for (let i = 0; i < n; i++) { const m = marks[i]; A.set([m.x, m.z, m.turn, m.kind], i * 4); B.set([m.left ? -1 : 1, m.weight, m.carries, m.drag], i * 4); C[i] = m.at }
    for (const a of sets) a.needsUpdate = true
  }
  use(day, radius)
  return {
    texture: target.texture, use,
    step(since) {
      let k = 0
      while (k < n && marks[k].at <= since) k++
      if (k === shown) return false
      shown = k
      const old = renderer.getRenderTarget(), auto = renderer.autoClear
      renderer.setClearColor(0, 0)
      renderer.setRenderTarget(target)
      renderer.autoClear = false
      renderer.clear()
      quad.instanceCount = k
      if (k > 0) renderer.render(mesh, flat)
      renderer.setRenderTarget(old)
      renderer.autoClear = auto
      return true
    },
  }
}
void SIZE
