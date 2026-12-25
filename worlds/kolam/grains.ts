// Flour in the air: the thread of grains between the fingers and the ground, the few that bounce, and the breath of dust.
import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cross, float, max, mix, normalize, positionGeometry, smoothstep, step, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl'

const COUNT = 3072
export const GRAVITY = 9.81

export interface Grains {
  mesh: THREE.Mesh
  /** what light a grain catches, already in scene units */
  light: { value: THREE.Color }
  /** a grain: where, how fast, how big (m). `life` caps it; grains otherwise end on the ground */
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life?: number): void
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number): void
  flush(): void
}

export function makeGrains(st: { uTime: any; readonly time: number }): Grains {
  const quad = new THREE.InstancedBufferGeometry()
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
  quad.setIndex([0, 1, 2, 0, 2, 3])
  quad.instanceCount = COUNT
  const from = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4).fill(-99), 4).setUsage(THREE.DynamicDrawUsage)
  const speed = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const kind = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 2), 2).setUsage(THREE.DynamicDrawUsage)
  quad.setAttribute('origin', from)
  quad.setAttribute('speed', speed)
  quad.setAttribute('kind', kind)
  quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 100)

  const light = uniform(new THREE.Color(1, 1, 1))
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  const a: any = attribute('origin', 'vec4'), v: any = attribute('speed', 'vec4'), k: any = attribute('kind', 'vec2')
  const age = st.uTime.sub(a.w).toVar()
  const dust = k.y
  const fall = float(-GRAVITY).mul(dust.oneMinus())
  // dust stops almost at once and then hangs; grains just fall
  const drag = float(1).sub(age.mul(-7).exp()).div(7)
  const travelled = mix(v.xyz.mul(age).add(vec3(0, 1, 0).mul(fall.mul(0.5).mul(age).mul(age))), v.xyz.mul(drag).add(vec3(0.004, 0.006, 0.003).mul(age)), dust)
  const at = a.xyz.add(travelled).toVar()
  const vel = mix(v.xyz.add(vec3(0, 1, 0).mul(fall.mul(age))), vec3(0, 0.001, 0), dust)
  const alive = step(0, age).mul(step(age, k.x)).mul(step(0.0003, at.y))
  const toEye = normalize(cameraPosition.sub(at))
  const along = normalize(vel.add(vec3(0, 1e-5, 0)))
  const side = normalize(cross(along, toEye))
  const upward = mix(along, normalize(cross(toEye, side)), dust)
  // a shutter of a hundredth of a second draws each grain into a short thread
  const half = mix(v.w.add(vel.length().mul(0.0042)), v.w.mul(age.mul(1.8).add(1)), dust)
  const wide = mix(v.w, v.w.mul(age.mul(1.8).add(1)), dust)
  const world = at.add(side.mul((positionGeometry as any).x.mul(wide))).add(upward.mul((positionGeometry as any).y.mul(half)))
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(mix(vec3(0, -50, 0), world, alive), 1))
  const c: any = (uv() as any).sub(0.5).mul(2)
  const look: any = varying(vec2(dust, age.div(max(k.x, 0.001))))
  const r01 = vec2(c.x, c.y.mul(mix(float(0.92), float(1), look.x))).length()
  // a grain has an edge; dust has none
  const round = mix(smoothstep(1, 0.25, r01), max(float(1).sub(r01), 0).pow(2), look.x)
  m.colorNode = (light as any).mul(mix(float(1), float(0.8), look.x))
  m.opacityNode = round.mul(mix(float(0.62), float(0.011).mul(look.y.oneMinus()).mul(smoothstep(0, 0.1, look.y)), look.x))
  const mesh = new THREE.Mesh(quad, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 5

  let next = 0
  let dirty = false
  const put = (x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, d: number) => {
    from.setXYZW(next, x, y, z, st.time)
    speed.setXYZW(next, vx, vy, vz, size)
    kind.setXY(next, life, d)
    next = (next + 1) % COUNT
    dirty = true
  }
  return {
    mesh, light: light as any,
    add: (x, y, z, vx, vy, vz, size, life = 0.6) => put(x, y, z, vx, vy, vz, size, life, 0),
    puff: (x, y, z, vx, vy, vz, size, life) => put(x, y, z, vx, vy, vz, size, life, 1),
    flush() { if (dirty) { from.needsUpdate = speed.needsUpdate = kind.needsUpdate = true; dirty = false } },
  }
}
