import * as THREE from 'three/webgpu'
import { color, float, mix, mx_noise_float, normalView, positionLocal, uniform, uv, vec3 } from 'three/tsl'
import { model } from '@core/assets'
import type { BoneName, Person } from '@core/people'
import { CAR } from './car.ts'
import type { Kit } from './cast.ts'
import type { Body, World } from './folk.ts'
import { thing } from './stuff.ts'

/** Something in somebody's hands. It is placed after the body has moved, so it hangs from them and never through them. */
export interface Held {
  hands: boolean
  loose: THREE.Object3D[]
  before?(dt: number, w: World, b: Body): void
  after?(dt: number, w: World, b: Body): void
  /** where they look when they look at it */
  eyes?(out: THREE.Vector3): THREE.Vector3
  /** something it does on its own now and then */
  tick?: number
}

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
const q = new THREE.Quaternion(), m = new THREE.Matrix4()

/** Hangs an object on a bone by saying where it goes on a body standing at rest: metres, +Z ahead, +X their left. */
function pin(p: Person, bone: BoneName, o: THREE.Object3D, x: number, y: number, z: number) {
  const { bones, boneInverses } = p.mesh.skeleton
  const k = bones.indexOf(p.bone(bone))
  m.compose(a.set(x, y, z), q.identity(), b.set(1, 1, 1)).premultiply(boneInverses[k])
  m.decompose(o.position, o.quaternion, o.scale)
  p.bone(bone).add(o)
}
function restOf(p: Person, bone: BoneName, out: THREE.Vector3) {
  const { bones, boneInverses } = p.mesh.skeleton
  return out.setFromMatrixPosition(m.copy(boneInverses[bones.indexOf(p.bone(bone))]).invert())
}
const cast = <T extends THREE.Object3D>(o: T) => { o.traverse((x) => { if ((x as THREE.Mesh).isMesh) x.castShadow = x.receiveShadow = true }); return o }

export async function kit(k: Kit, p: Person, body: Body): Promise<Held | null> {
  const here = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
  const L = new THREE.Vector3(), R = new THREE.Vector3()
  const local = (x: number, y: number, z: number, out: THREE.Vector3) => p.root.localToWorld(out.set(x, y, z))
  const s = p.height / 1.75

  switch (k) {
    case 'phone': {
      const g = phone()
      return {
        hands: false, loose: [g.root],
        after(_, w, who) {
          const on = who.look.kind === 'phone' || who.rider.k === 'phone' || who.phone
          g.root.visible = who.root.visible && on
          g.glow.value = w.stalled ? 1.3 : 1
          if (!on) return
          hold(p, 'R', g.root, who.head)
        },
        eyes: (out) => out.copy(g.root.position),
      }
    }
    case 'headphones': {
      const g = new THREE.Group()
      const eye = p.height - 0.115
      const shell = new THREE.MeshPhysicalNodeMaterial({ color: '#191a1c', roughness: 0.38, clearcoat: 0.4, clearcoatRoughness: 0.3 })
      const pad = new THREE.MeshStandardNodeMaterial({ color: '#0d0d0e', roughness: 0.85 })
      const r = 0.087
      const band = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0065, 10, 40, Math.PI), shell)
      band.scale.set(1, 1.42, 1.7)
      g.add(band)
      for (const x of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.018, 6, 24), shell)
        cup.scale.set(0.42, 1, 0.92)
        cup.position.set(x * (r + 0.006), -0.004, 0)
        const soft = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.01, 10, 28), pad)
        soft.rotation.y = Math.PI / 2
        soft.scale.y = 1.25
        soft.position.set(x * (r - 0.008), -0.004, 0)
        g.add(cup, soft)
      }
      restOf(p, 'head', here)
      pin(p, 'head', cast(g), 0, eye - 0.012, here.z + 0.018)
      return { hands: false, loose: [] }
    }
    case 'balloon': return balloon(p)
    case 'box': {
      const g = cast(await box())
      const y = 0.98 * s, z = 0.29
      return {
        hands: true, loose: [g],
        before(_, w, who) { local(-0.205, y - 0.02, z + 0.01, R); local(0.205, y - 0.02, z + 0.01, L); p.reach('R', R); p.reach('L', L) },
        after(_, w, who) {
          // it rides on the forearms: the hands say where it is
          p.bone('handL').getWorldPosition(a); p.bone('handR').getWorldPosition(b)
          c.addVectors(a, b).multiplyScalar(0.5)
          local(0, y - 0.13, z + 0.02, here)
          g.position.set(here.x * 0.7 + c.x * 0.3, here.y * 0.6 + (c.y - 0.1) * 0.4, here.z)
          g.quaternion.setFromAxisAngle(up, p.root.parent!.rotation.y)
          g.visible = who.root.visible
          void w
        },
        eyes: (out) => out.copy(g.position).setY(g.position.y + 0.3),
      }
    }
    case 'cake':
    case 'duck': {
      const g = k === 'cake' ? cast(await cake()) : cast(await duck())
      const y = (k === 'cake' ? 1.0 : 1.02) * s, z = k === 'cake' ? 0.3 : 0.24, half = k === 'cake' ? 0.125 : 0.07
      return {
        hands: true, loose: [g],
        before() { local(-half, y, z - 0.02, R); local(half, y, z - 0.02, L); p.reach('R', R); p.reach('L', L) },
        after(_, __, who) {
          local(0, y + (k === 'cake' ? 0.022 : -0.025), z, g.position)
          g.quaternion.setFromAxisAngle(up, p.root.parent!.rotation.y)
          g.visible = who.root.visible
        },
        eyes: (out) => out.copy(g.position),
      }
    }
    default: return null
  }
}

/** Between the fingers and the thumb, tipped to face its owner. */
export function hold(p: Person, side: 'L' | 'R', o: THREE.Object3D, eyes: THREE.Vector3) {
  p.bone(`index1${side}` as BoneName).getWorldPosition(a)
  p.bone(`little1${side}` as BoneName).getWorldPosition(b)
  p.bone(`middle3${side}` as BoneName).getWorldPosition(c)
  a.add(b).multiplyScalar(0.5).lerp(c, 0.4)
  b.copy(eyes).sub(a).normalize()
  o.position.copy(a).addScaledVector(b, 0.014)
  o.lookAt(eyes)
}

export function phone() {
  const root = new THREE.Group()
  const w = 0.071, h = 0.148, r = 0.011
  const s = new THREE.Shape()
  s.moveTo(-w / 2 + r, -h / 2).lineTo(w / 2 - r, -h / 2).quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r).lineTo(w / 2, h / 2 - r).quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2)
    .lineTo(-w / 2 + r, h / 2).quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r).lineTo(-w / 2, -h / 2 + r).quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
  const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.005, bevelThickness: 0.0015, bevelSize: 0.0012, bevelSegments: 3 }), GLASS.slab ??= new THREE.MeshStandardNodeMaterial({ color: '#17181a', roughness: 0.3 }))
  slab.position.z = -0.005
  slab.castShadow = true
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.005, h - 0.006), (GLASS.lit ??= screen()))
  const glow = (face.userData.glow = { value: 1 }), scroll = (face.userData.scroll = { value: 0 })
  face.position.z = 0.0018
  root.add(slab, face)
  return { root, glow, scroll, face }
}
/** Every phone is the same phone. What is on it belongs to the one it is drawn on. */
const GLASS: { slab?: THREE.Material; lit?: THREE.Material } = {}
function screen() {
  const lit = new THREE.MeshBasicNodeMaterial(), v: any = uv()
  const own = (k: string): any => (uniform(0) as any).onObjectUpdate(({ object }: any) => object.userData[k].value)
  // rows of somebody else's life, going past
  const row: any = v.y.mul(7).add(own('scroll'))
  const n: any = mx_noise_float(vec3(row.floor().mul(3.1), v.x.mul(3).floor(), 4))
  const page: any = mix(color('#dfe9ff'), mix(color('#7c93c8'), color('#c98f6a'), n.add(0.5)), row.fract().smoothstep(0.12, 0.2).mul(row.fract().smoothstep(0.9, 0.8)).mul(0.75))
  // switched off it is still a piece of glass, with a ceiling in it
  lit.colorNode = page.mul(own('glow')).mul(1.5).add(vec3(0.011, 0.012, 0.014).mul(v.y.mul(0.8).add(v.x.mul(0.5)).fract().smoothstep(0.5, 0.56).mul(1.6).add(0.4)))
  return lit
}

function cardboard() {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, side: THREE.DoubleSide })
  const p: any = positionLocal
  mat.colorNode = (color('#8a6440') as any).mul(mx_noise_float(p.mul(vec3(60, 14, 60))).mul(0.12).add(1)).mul(mx_noise_float(p.mul(9)).mul(0.16).add(0.98))
  return mat
}
async function box() {
  const g = new THREE.Group()
  const mat = cardboard()
  const W = 0.38, H = 0.25, D = 0.28
  const add = (w: number, h: number, x: number, y: number, z: number, rx: number, ry: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.004), mat); o.position.set(x, y, z); o.rotation.set(rx, ry, 0, 'YXZ'); g.add(o); return o }
  add(W, H, 0, H / 2, D / 2, 0, 0); add(W, H, 0, H / 2, -D / 2, 0, 0)
  add(D, H, W / 2, H / 2, 0, 0, Math.PI / 2); add(D, H, -W / 2, H / 2, 0, 0, Math.PI / 2)
  add(W, D, 0, 0.004, 0, Math.PI / 2, 0)
  // flaps, folded down outside by somebody in a hurry
  add(W * 0.98, 0.12, 0, H - 0.045, D / 2 + 0.026, -0.35, 0)
  add(D * 0.96, 0.12, W / 2 + 0.028, H - 0.045, 0, -0.38, Math.PI / 2)
  add(D * 0.96, 0.12, -W / 2 - 0.022, H - 0.045, 0, -0.3, -Math.PI / 2)
  const [plant, frame, clock] = await Promise.all([thing('potted_plant_04'), thing('standing_picture_frame_01'), thing('alarm_clock_01')])
  const fit = (o: THREE.Object3D, h: number) => { const b = new THREE.Box3().setFromObject(o); o.scale.multiplyScalar(h / (b.max.y - b.min.y)); return o }
  fit(plant, 0.3); plant.position.set(-0.08, 0.05, 0.01)
  fit(frame, 0.23); frame.position.set(0.1, 0.09, -0.06); frame.rotation.set(0.16, 0.5, 0.12)
  fit(clock, 0.14); clock.position.set(0.1, 0.13, 0.06); clock.rotation.y = -0.5
  g.add(plant, frame, clock)
  return g
}
async function cake() {
  const g = new THREE.Group()
  const c1 = await thing('strawberry_chocolate_cake')
  const b1 = new THREE.Box3().setFromObject(c1)
  c1.scale.multiplyScalar(0.23 / (b1.max.x - b1.min.x))
  c1.position.y = 0.006
  const board = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.142, 0.006, 48), new THREE.MeshStandardNodeMaterial({ color: '#cfcabc', metalness: 0.6, roughness: 0.35 }))
  g.add(c1, board)
  const wax = new THREE.MeshStandardNodeMaterial({ color: '#d8d2c0', roughness: 0.5 })
  for (let i = 0; i < 5; i++) { const o = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.0026, 0.06, 8), wax); o.position.set(Math.cos(i * 1.26) * 0.055, 0.1, Math.sin(i * 1.26) * 0.055); o.rotation.z = Math.sin(i * 5) * 0.1; g.add(o) }
  return g
}
async function duck() {
  const g = new THREE.Group()
  const d = await model('rubber_duck_toy')
  const b1 = new THREE.Box3().setFromObject(d)
  d.scale.multiplyScalar(0.17 / (b1.max.y - b1.min.y))
  g.add(d)
  return g
}

/** A balloon knows more about the motor than anyone: it is lighter than the air, so it goes the other way. */
function balloon(p: Person): Held {
  const R = 0.135, N = 12, LEN = 1.12, seg = LEN / N
  const pts = [] as [number, number][]
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI
    const low = Math.max(0, -Math.cos(t))
    pts.push([Math.sin(t) * R * (1 - 0.16 * low ** 2) + 1e-4, -Math.cos(Math.PI - t) * R * (1 + 0.24 * low)])
  }
  const skin = new THREE.MeshPhysicalNodeMaterial({ color: '#a3130f', roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.12, side: THREE.FrontSide })
  const n: any = normalView
  // latex lets the lamp through at the rim, where there is more of it to go through
  ;(skin as any).emissiveNode = (color('#ff2a14') as any).mul(float(1).sub(n.z.abs()).pow(1.5).mul(0.09).add(0.035))
  const ball = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 48), skin)
  const knot = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.02, 14), skin)
  knot.position.y = -R * 1.24 - 0.006
  ball.add(knot)
  // it hangs right under a lamp, over everybody's heads: no shadow, or its owner stands in the dark
  const line = new THREE.BufferGeometry()
  const SIDES = 4
  const tube = new Float32Array((N + 1) * SIDES * 3)
  const idx: number[] = []
  for (let i = 0; i < N; i++) for (let k = 0; k < SIDES; k++) { const a0 = i * SIDES + k, a1 = i * SIDES + ((k + 1) % SIDES); idx.push(a0, a0 + SIDES, a1, a1, a0 + SIDES, a1 + SIDES) }
  line.setAttribute('position', new THREE.BufferAttribute(tube, 3))
  line.setIndex(idx)
  const string = new THREE.Mesh(line, new THREE.MeshBasicNodeMaterial({ color: '#8f8a80', side: THREE.DoubleSide }))
  string.frustumCulled = false
  const x = Array.from({ length: N + 1 }, (_, i) => new THREE.Vector3(0, 0.95 + i * seg, 0)), old = x.map((v) => v.clone())
  const grip = new THREE.Vector3(), aim = new THREE.Vector3()
  let started = false
  return {
    hands: true, loose: [ball, string],
    before(_, __, who) { p.root.localToWorld(aim.set(-0.19, 1.02 * (p.height / 1.75), 0.2)); p.reach('R', aim, 0.95); void who },
    after(dt, w, who) {
      ball.visible = string.visible = who.root.visible
      if (!who.root.visible) { started = false; return }
      p.bone('handR').getWorldPosition(grip); p.bone('middle1R').getWorldPosition(a); grip.lerp(a, 0.8)
      if (!started) { started = true; for (let i = 0; i <= N; i++) { x[i].set(grip.x, grip.y + i * seg, grip.z); old[i].copy(x[i]) } }
      const steps = 3, h = Math.min(dt, 0.034) / steps
      for (let s = 0; s < steps; s++) {
        for (let i = 0; i <= N; i++) {
          const top = i === N
          const v = b.copy(x[i]).sub(old[i]).multiplyScalar(top ? 1 - 1.7 * h : 1 - 2.2 * h)
          old[i].copy(x[i])
          // the car's own acceleration is gravity's little helper
          const g = 9.8 + w.a * 3.2
          x[i].add(v)
          x[i].y += (top ? g * 0.42 : -g * 0.25) * h * h
          if (top) { x[i].x += Math.sin(w.now * 0.0007 + 1) * 0.05 * h * h; x[i].z += Math.cos(w.now * 0.0009) * 0.05 * h * h }
        }
        for (let k = 0; k < 7; k++) {
          x[0].copy(grip)
          for (let i = 0; i < N; i++) {
            a.subVectors(x[i + 1], x[i])
            const d = a.length() || 1e-5
            // the top link gives a little, which is what makes it bob
            const e = ((d - seg) / d) * (i === N - 1 ? 0.3 : 1)
            const wa = i === 0 ? 0 : 0.5, wb = i === 0 ? 1 : 0.5
            x[i].addScaledVector(a, e * wa * (i === N - 1 ? 1.7 : 1)); x[i + 1].addScaledVector(a, -e * wb * (i === N - 1 ? 0.3 : 1))
          }
        }
        const t = x[N], cy = t.y + R * 1.24
        // ceiling, the lintel on the way out, walls, heads
        const roof = Math.min(who.inside ? CAR.h : 9, CAR.door + Math.max(0, Math.abs(t.z + 0.16) - 0.2))
        if (cy + R > roof) t.y -= cy + R - roof
        if (who.inside) { t.x = THREE.MathUtils.clamp(t.x, -CAR.w / 2 + R, CAR.w / 2 - R); t.z = THREE.MathUtils.clamp(t.z, R + 0.01, CAR.d - R) }
        a.set(t.x - who.head.x, cy - who.head.y, t.z - who.head.z)
        const d = a.length()
        if (d < R + 0.16) t.addScaledVector(a, (R + 0.16 - d) / (d || 1))
      }
      const t = x[N]
      ball.position.set(t.x, t.y + R * 1.24, t.z)
      a.subVectors(x[N], x[N - 2]).normalize()
      ball.quaternion.setFromUnitVectors(c.set(0, 1, 0), a.lerp(c, 0.35).normalize())
      for (let i = 0; i <= N; i++) for (let k = 0; k < SIDES; k++) { const j = (i * SIDES + k) * 3, r = 0.0009, an = (k / SIDES) * Math.PI * 2; tube[j] = x[i].x + Math.cos(an) * r; tube[j + 1] = x[i].y; tube[j + 2] = x[i].z + Math.sin(an) * r }
      line.attributes.position.needsUpdate = true
    },
  }
}
