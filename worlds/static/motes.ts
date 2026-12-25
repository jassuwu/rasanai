import * as THREE from 'three/webgpu'
import { attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, float, Fn, length, max, positionGeometry, screenSize, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl'
import { random, wander } from '@core/feel'
import type { Charge } from './charge'
import { GLASS, HX, HY, sag } from './place'

/** Dust in the air between you and the set. It drifts until the glass wants it. */
export interface Motes {
  mesh: THREE.Mesh
  lamp: { value: number }
  /** Metres per second of whatever is moving through it, and where. */
  stir(at: THREE.Vector3, velocity: THREE.Vector3): void
  step(dt: number, t: number): void
}

const BOX = { x: 0.42, y: 0.34, z: 0.55 }

export function motes(count: number, field: Charge, picture: any, breath: any): Motes {
  const r = random('motes')
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.instanceCount = count
  const data = new Float32Array(count * 4)
  const attr = new THREE.InstancedBufferAttribute(data, 4)
  attr.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('mote', attr)
  const vel = new Float32Array(count * 3)
  const heavy = new Float32Array(count)
  const spawn = (i: number, anywhere: boolean) => {
    data[i * 4] = GLASS.x + r.range(-BOX.x, BOX.x)
    data[i * 4 + 1] = GLASS.y + (anywhere ? r.range(-BOX.y, BOX.y) : r.range(-BOX.y, BOX.y))
    data[i * 4 + 2] = GLASS.z + (anywhere ? BOX.z * r() ** 0.8 : BOX.z * (0.55 + 0.45 * r()))
    data[i * 4 + 3] = 0.00012 + 0.00034 * r() ** 4
    vel[i * 3] = vel[i * 3 + 1] = vel[i * 3 + 2] = 0
    heavy[i] = 0.6 + 0.9 * r()
  }
  for (let i = 0; i < count; i++) spawn(i, true)

  const u = { lamp: uniform(1) }
  const m = new THREE.NodeMaterial()
  m.transparent = true
  m.depthWrite = false
  m.blending = THREE.AdditiveBlending
  const M: any = attribute('mote', 'vec4')
  const view = cameraViewMatrix.mul(vec4(M.xyz, 1))
  const pixel: any = (max as any)(view.z.negate(), 0.02).mul(2).div((cameraProjectionMatrix as any).element(1).element(1)).div(screenSize.y)
  const size = max(M.w, pixel.mul(0.85))
  m.vertexNode = cameraProjectionMatrix.mul(view.add(vec4(positionGeometry.xy.mul(size), 0, 0)))
  // one that drifts right past the lens would be a pea
  const cover = varying(clamp(M.w.div(size), 0, 1).pow(1.5).mul(smoothstep(0.14, 0.32, view.z.negate())), 'mCover')
  const at: any = varying(M.xyz, 'mAt')
  const q = varying(positionGeometry.xy, 'mQ')
  m.fragmentNode = Fn(() => {
    const p = at.sub(vec3(GLASS.x, GLASS.y, GLASS.z))
    const z = max(p.z, 0.004)
    const uv = clamp(p.xy.div(vec2(HX * 2, -HY * 2)).div(z.mul(2).add(1)).add(0.5), 0.02, 0.98)
    const lod = clamp(z.mul(1.6).div(HX * 2).mul(720).max(1).log2(), 3, 9)
    const glow = picture.sample(uv).level(lod).rgb.mul(0.9).div(z.mul(z).mul(30).add(1))
    // the street lamp only reaches a slab of the air; the rest of the dust is there but you cannot see it
    const beam = smoothstep(0.34, 0.2, p.y.sub(p.z.mul(0.42)).sub(0.03).abs())
    const lit = glow.mul(breath).mul(1.3).add(vec3(1, 0.42, 0.1).mul(u.lamp).mul(beam).mul(0.9))
    const soft = smoothstep(1, 0.25, length(q))
    const edge = smoothstep(BOX.z, BOX.z * 0.7, p.z)
    return vec4(lit.mul(soft).mul(cover).mul(edge), 1)
  })()
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 6

  const e = new THREE.Vector3()
  const hand = new THREE.Vector3(9, 9, 9)
  const push = new THREE.Vector3()
  let slice = 0
  const pull = new Float32Array(count * 3)
  void float
  return {
    mesh, lamp: u.lamp,
    stir(a, v) { hand.copy(a); push.copy(v) },
    step(dt, t) {
      slice = (slice + 1) % 5
      const keep = Math.exp(-dt * 3.2)
      for (let i = 0; i < count; i++) {
        const i3 = i * 3
        const i4 = i * 4
        const x = data[i4], y = data[i4 + 1], z = data[i4 + 2]
        if (i % 5 === slice) {
          field.pull(x - GLASS.x, y - GLASS.y, z - GLASS.z, e)
          pull[i3] = e.x; pull[i3 + 1] = e.y; pull[i3 + 2] = e.z
        }
        const k = 0.42 / heavy[i]
        const s = i * 0.61
        let ax = 0.012 * wander(t * 0.21 + s, 1) + 0.006 * Math.sin(y * 9 + t * 0.2)
        let ay = 0.01 * wander(t * 0.19 + s, 2) + 0.004 - 0.003 * heavy[i]
        let az = 0.01 * wander(t * 0.17 + s, 3)
        const dx = x - hand.x, dy = y - hand.y, dz = z - hand.z
        const near = Math.exp(-(dx * dx + dy * dy + dz * dz) / 0.0045)
        ax += push.x * near * 0.75; ay += push.y * near * 0.75; az += push.z * near * 0.75
        vel[i3] = (vel[i3] + pull[i3] * k * dt) * keep + ax * (1 - keep)
        vel[i3 + 1] = (vel[i3 + 1] + pull[i3 + 1] * k * dt) * keep + ay * (1 - keep)
        vel[i3 + 2] = (vel[i3 + 2] + pull[i3 + 2] * k * dt) * keep + az * (1 - keep)
        data[i4] = x + vel[i3] * dt
        data[i4 + 1] = y + vel[i3 + 1] * dt
        data[i4 + 2] = z + vel[i3 + 2] * dt
        const lx = x - GLASS.x, ly = y - GLASS.y
        if (Math.abs(lx) < HX && Math.abs(ly) < HY && z - GLASS.z - sag(lx, ly) < 0.0008) {
          if (field.at(lx, ly) > 0.12) field.settle(lx, ly, 0.5)
          spawn(i, false)
        } else if (Math.abs(lx) > BOX.x || Math.abs(ly) > BOX.y || z < GLASS.z - 0.03 || z > GLASS.z + BOX.z) spawn(i, false)
      }
      push.multiplyScalar(Math.exp(-dt * 8))
      attr.needsUpdate = true
    },
  }
}
