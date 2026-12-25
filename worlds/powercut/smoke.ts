// The thread that goes up from a wick when the flame has just left it.
import * as THREE from 'three/webgpu'
import { Fn, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, mx_noise_float, positionLocal, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl'
import { damp } from '@core/feel'

export function smoke(uTime: any) {
  const g = new THREE.PlaneGeometry(2, 1, 1, 48)
  g.translate(0, 0.5, 0)
  const uRoot = uniform(new THREE.Vector3()), uAir = uniform(new THREE.Vector3()), uAge = uniform(99), uLight = uniform(new THREE.Color(0, 0, 0))
  const m = new THREE.NodeMaterial() as any
  m.transparent = true
  m.depthWrite = false
  m.side = THREE.DoubleSide
  const k: any = positionLocal.y, x: any = varying(positionLocal.x), v: any = varying(k)
  const tall = (uAge as any).mul(0.21).min(0.42)
  m.vertexNode = Fn(() => {
    const y: any = k.mul(tall)
    const curl = (s: number): any => mx_noise_float(vec3(y.mul(9).sub((uTime as any).mul(1.5)), (uTime as any).mul(0.22), s)).mul(y.mul(y).mul(0.95).add(y.mul(0.05)))
    const c: any = (uRoot as any).add(vec3(curl(1) as any, y, curl(7) as any) as any).add((uAir as any).mul(y.mul(y).mul(2.2)))
    const side = cameraPosition.sub(c).cross(vec3(0, 1, 0)).normalize()
    const w = y.mul(0.03).add(0.0011).mul(mx_noise_float(vec3(y.mul(21).sub((uTime as any).mul(2.1)), 3, 4)).mul(0.6).add(0.8))
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(c.add(side.mul(positionLocal.x).mul(w)), 1))
  })()
  m.fragmentNode = Fn(() => {
    const thread = exp(x.mul(x).mul(-3.5)).sub(0.03).max(0)
    const fresh = smoothstep(4.6, 0.6, uAge)
    const a = thread.mul(fresh).mul(smoothstep(1, 0.35, v)).mul(smoothstep(0, 0.02, v)).mul(0.5)
    return vec4(uLight as any, a)
  })()
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 19
  let age = 99
  const air = new THREE.Vector3()
  return {
    mesh,
    start() { age = 0 },
    stop() { age = 99 },
    step(dt: number, root: THREE.Vector3, wind: THREE.Vector3, r: number, gg: number, b: number) {
      age = Math.min(99, age + dt)
      uAge.value = age
      uRoot.value.copy(root)
      air.x = damp(air.x, wind.x, 2.5, dt); air.z = damp(air.z, wind.z, 2.5, dt)
      uAir.value.copy(air)
      ;(uLight.value as THREE.Color).setRGB(r, gg, b)
    },
  }
}
