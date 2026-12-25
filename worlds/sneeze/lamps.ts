import * as THREE from 'three/webgpu'
import { Fn, Loop, cameraPosition, cameraViewMatrix, color, dot, float, length, mix, mx_noise_float, normalWorld, positionLocal, positionWorld, pow, smoothstep, uniform, uniformArray, vec3, vec4 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { damp, random } from '@core/feel'
import { TABLES, TABLE_Y, TOP } from './room.ts'
import { turned } from './kit.ts'

export interface Lamps {
  /** 0..1 flicker of everything electric */
  power: { value: number }
  /** A shove from a point in the room. */
  blast(from: THREE.Vector3, dir: THREE.Vector3, strength: number, speed: number): void
  step(dt: number): void
  pendants: THREE.Object3D[]
}

/**
 * Every desk lamp in the room as one light. Each is a cone pointing down, and what they add up to at a point is one
 * direction and one brightness, so a material answers once and not once for each lamp.
 */
class DeskLamps extends THREE.Light {
  constructor(readonly at: THREE.Vector3[]) { super('#ffcf96', 2.8) }
}
class DeskLampsNode extends (THREE as any).AnalyticLightNode {
  static get type() { return 'DeskLampsNode' }
  setupDirect() {
    const at = (this as any).light.at as THREE.Vector3[]
    const lamps: any = uniformArray(at, 'vec3')
    const REACH = 4.2
    const sum: any = Fn(() => {
      const all = vec3(0).toVar()
      Loop(at.length, ({ i }: any) => {
        const d = lamps.element(i).sub(positionWorld).toVar()
        const r2 = dot(d, d).toVar(), up = d.mul(r2.inverseSqrt()).toVar()
        const cut = float(1).sub(r2.div(REACH * REACH).pow(2)).clamp(0, 1)
        all.addAssign(up.mul(smoothstep(Math.cos(1.15), Math.cos(0.115), up.y)).mul(cut.mul(cut)).div(r2.max(0.01)))
      })
      return all
    })().toVar()
    const much = length(sum).max(1e-5)
    return { lightColor: (this as any).colorNode.mul(much), lightDirection: cameraViewMatrix.mul(vec4(sum.div(much), 0)).xyz }
  }
}
;(DeskLamps as any).registerNode(DeskLampsNode)

/** The green shade: a trough of cased glass, closed at both ends. */
function shade() {
  const nu = 40, nv = 18, L = 0.135, R = 0.062
  const build = (inset: number, flip: boolean) => {
    const pos: number[] = [], idx: number[] = [], uvs: number[] = []
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = (i / nu) * 2 - 1, v = j / nv
      const end = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 7)), 0.42)
      const a = Math.PI * (0.02 + v * 0.96)
      const r = (R - inset) * (0.25 + 0.75 * end)
      const drop = Math.sin(a)
      pos.push(u * (L - inset), Math.max(0, drop) * r * 1.05 * end - (1 - end) * 0.004, -Math.cos(a) * r * 1.18)
      uvs.push(i / nu, v)
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j, b = a + nv + 1
      if (flip) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, b, a + 1, b + 1)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals()
    return g
  }
  return [build(0, false), build(0.004, true)] as const
}

export function lamps(scene: THREE.Scene, brass: THREE.Material): Lamps {
  const rnd = random(44)
  const power = uniform(1)
  const [outer, inner] = shade()
  const glass = new THREE.MeshStandardNodeMaterial({ roughness: 0.09, side: THREE.DoubleSide })
  // The tube is brightest behind the middle of the glass and the green is thicker seen edge-on.
  const facing = dot(normalWorld, cameraPosition.sub(positionWorld).normalize()).abs()
  const core = smoothstep(0.15, 0.0, positionLocal.x.abs()).mul(0.7).add(0.3).mul(smoothstep(0.075, 0.0, positionLocal.y).mul(0.75).add(0.35))
  glass.colorNode = color('#0c5a34')
  glass.emissiveNode = mix(vec3(0.004, 0.09, 0.035), vec3(0.05, 0.62, 0.24), core.mul(pow(facing, 0.7))).mul(1.25).mul(power)
  const milk = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  milk.colorNode = vec3(1.0, 0.72, 0.4).mul(smoothstep(0.16, 0.02, positionLocal.x.abs()).mul(3.4).add(0.9)).mul(power)

  const metal = mergeGeometries([
    turned([[0, 0.0], [0.082, 0.0], [0.086, 0.006], [0.08, 0.014], [0.05, 0.02], [0.028, 0.03], [0.014, 0.05], [0.011, 0.09]], 36, 4),
    new THREE.CylinderGeometry(0.0065, 0.0065, 0.25, 14).translate(0, 0.19, 0),
    turned([[0.0065, 0], [0.013, 0.006], [0.013, 0.012], [0.0065, 0.018]], 20, 3).translate(0, 0.2, 0),
    turned([[0.006, 0], [0.016, 0.01], [0.012, 0.022], [0, 0.028]], 20, 3).translate(0, 0.31, 0),
    new THREE.CylinderGeometry(0.005, 0.005, 0.29, 10).rotateZ(Math.PI / 2).translate(0, 0.315, 0),
    new THREE.SphereGeometry(0.009, 14, 10).translate(0.146, 0.315, 0), new THREE.SphereGeometry(0.009, 14, 10).translate(-0.146, 0.315, 0),
    new THREE.BoxGeometry(0.012, 0.02, 0.05).translate(0, 0.338, -0.035),
  ].map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n }))!

  const spots: { x: number; z: number; ry: number; lit: boolean }[] = []
  TABLES.forEach((T, i) => { for (const [k, dz] of [1.75, 3.35, 4.95].entries()) spots.push({ x: T.x + rnd.range(-0.04, 0.04) + (i === 0 && k === 0 ? 0.1 : 0), z: T.z0 - dz + rnd.range(-0.08, 0.08), ry: Math.PI / 2 + rnd.range(-0.12, 0.12), lit: !(i === 2 && k === 1) }) })
  spots.push({ x: -0.55, z: -12.35, ry: 0.1, lit: true })
  const n = spots.length
  const heads = new THREE.InstancedMesh(outer, glass, n), under = new THREE.InstancedMesh(inner, milk, n)
  const stands: THREE.BufferGeometry[] = []
  const M = new THREE.Matrix4(), T2 = new THREE.Matrix4()
  spots.forEach((s, i) => {
    M.makeRotationY(s.ry).setPosition(s.x, s.z < -12 ? 1.145 : TABLE_Y, s.z)
    stands.push(metal.clone().applyMatrix4(M))
    M.multiply(T2.makeRotationX(rnd.range(-0.05, 0.05)).setPosition(0, 0.318, 0))
    heads.setMatrixAt(i, M); under.setMatrixAt(i, M)
  })
  const bodies = new THREE.Mesh(mergeGeometries(stands)!, brass)
  for (const m of [heads, under, bodies]) { m.castShadow = false; m.receiveShadow = true; m.frustumCulled = false; scene.add(m) }

  const light = new DeskLamps(spots.filter((s) => s.lit).map((s) => new THREE.Vector3(s.x, (s.z < -12 ? 1.145 : TABLE_Y) + 0.34, s.z)))
  scene.add(light)

  // --- opal globes on long brass rods
  const opal = new THREE.MeshStandardNodeMaterial({ roughness: 0.12 })
  opal.colorNode = vec3(0.86, 0.8, 0.68)
  const rim = dot(normalWorld, cameraPosition.sub(positionWorld).normalize()).abs()
  opal.emissiveNode = vec3(1, 0.68, 0.36).mul(pow(rim, 0.8).mul(0.75).add(0.35)).mul(0.62).mul(power).mul(mx_noise_float(positionWorld.mul(9)).mul(0.06).add(1))
  const globe = turned([[0, -0.36], [0.09, -0.348], [0.158, -0.29], [0.188, -0.2], [0.17, -0.1], [0.115, -0.035], [0.07, -0.01], [0.066, 0]], 40, 5)
  const fitting = turned([[0.07, -0.004], [0.078, 0.004], [0.074, 0.022], [0.05, 0.05], [0.03, 0.075], [0.022, 0.12], [0.014, 0.15], [0.009, 0.16]], 32, 4)
  const L = 2.3
  const pendants: THREE.Object3D[] = []
  const bobs: { o: THREE.Object3D; x: number; z: number; vx: number; vz: number; w2: number; loss: number; hitAt: number; hx: number; hz: number }[] = []
  for (const x of [-3.0, 1.9]) for (const z of [-1.7, -5.85, -9.6, -12.9]) {
    const o = new THREE.Group()
    o.position.set(x, TOP - 0.16, z)
    const g = new THREE.Mesh(globe, opal); g.position.y = -L
    const f = new THREE.Mesh(fitting, brass); f.position.y = -L
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, L - 0.15, 10).translate(0, -(L - 0.15) / 2, 0), brass)
    const rose = new THREE.Mesh(turned([[0.0, -0.05], [0.02, -0.05], [0.03, -0.03], [0.075, -0.012], [0.085, 0]], 28, 3), brass)
    o.add(g, f, rod, rose)
    o.traverse((m) => { m.castShadow = false; m.receiveShadow = true })
    scene.add(o)
    pendants.push(o)
    bobs.push({ o, x: rnd.range(-0.004, 0.004), z: rnd.range(-0.004, 0.004), vx: 0, vz: 0, w2: 9.81 / (L + rnd.range(0, 0.25)), loss: rnd.range(0.07, 0.11), hitAt: -1, hx: 0, hz: 0 })
  }
  let clock = 0
  const d = new THREE.Vector3()
  return {
    power, pendants,
    blast(from, dir, strength, speed) {
      for (const b of bobs) {
        d.set(b.o.position.x, b.o.position.y - L, b.o.position.z).sub(from)
        const r = d.length()
        const k = strength * (0.55 + 0.45 * d.dot(dir) / r) / (1 + r * 0.14)
        b.hitAt = clock + r / speed; b.hx = (d.x / r) * k; b.hz = (d.z / r) * k
      }
    },
    step(dt) {
      clock += dt
      for (const b of bobs) {
        if (b.hitAt >= 0 && clock >= b.hitAt) { b.vx += b.hx; b.vz += b.hz; b.hitAt = -1 }
        const n = 2
        for (let i = 0; i < n; i++) {
          const h = dt / n
          b.vx += (-b.w2 * Math.sin(b.x) - b.loss * b.vx) * h; b.x += b.vx * h
          b.vz += (-b.w2 * Math.sin(b.z) - b.loss * b.vz) * h; b.z += b.vz * h
        }
        // x swings about the z axis and the other way round
        b.o.rotation.set(-b.z, 0, b.x)
      }
      light.intensity = damp(light.intensity, 3.2 * power.value, 30, Math.max(dt, 1 / 120))
    },
  }
}
