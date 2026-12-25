// Chalk in the air. It only exists where the sun finds it.
import * as THREE from 'three/webgpu'
import { cameraPosition, cross, float, hash, instanceIndex, positionGeometry, sin, smoothstep, uv, vec3 } from 'three/tsl'
import type { Stage } from '@core/stage'
import { reducedMotion } from '@core/stage'

export function makeDust(st: Stage, lit: (p: any) => any, n = 520) {
  const g = new THREE.PlaneGeometry(1, 1)
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }) as any
  const i = instanceIndex, t = st.uTime.mul(reducedMotion ? 0.25 : 1)
  const h = (k: number): any => hash((i as any).add(k * 977))
  const box = vec3(0.72, 0.42, 0.7)
  // Slow, never straight, always a little downward.
  const drift = vec3(sin(t.mul(h(1).mul(0.16).add(0.05)).add(h(2).mul(40))).mul(0.05), t.mul(h(3).mul(-0.004).sub(0.0012)), sin(t.mul(h(4).mul(0.13).add(0.04)).add(h(5).mul(40))).mul(0.05))
  const p: any = vec3(h(6), h(7), h(8)).add(drift.div(box)).fract().sub(vec3(0.5, 0, 0.5)).mul(box).add(vec3(-0.03, 0.01, -0.06))
  const to = cameraPosition.sub(p), dir = to.normalize(), right = cross(vec3(0, 1, 0), dir).normalize(), up = cross(dir, right)
  const size = h(9).pow(3).mul(0.00042).add(0.00012)
  m.positionNode = p.add(right.mul(positionGeometry.x).add(up.mul(positionGeometry.y)).mul(size))
  const near = smoothstep(0.05, 0.12, to.length())
  const twinkle = sin(t.mul(h(10).mul(2).add(0.6)).add(h(11).mul(30))).mul(0.35).add(0.65)
  m.colorNode = vec3(1, 0.8, 0.52).mul(lit(p)).mul(smoothstep(0.5, 0.08, uv().sub(0.5).length())).mul(near).mul(twinkle).mul(float(1.5))
  const mesh = new THREE.InstancedMesh(g, m, n)
  const id = new THREE.Matrix4()
  for (let k = 0; k < n; k++) mesh.setMatrixAt(k, id)
  mesh.frustumCulled = false; mesh.renderOrder = 40
  return mesh
}
