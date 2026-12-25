import * as THREE from 'three/webgpu'
import { mrt, uniform, varying, vec3, vec4 } from 'three/tsl'

const now = uniform(new THREE.Matrix4()), before = uniform(new THREE.Matrix4())
const viewNow = uniform(new THREE.Matrix4()), viewBefore = uniform(new THREE.Matrix4())
const m = new THREE.Matrix4()
let first = true

/** Call after the camera has moved and before drawing. */
export function track(camera: THREE.PerspectiveCamera) {
  camera.updateMatrixWorld()
  m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  before.value.copy(first ? m : now.value); viewBefore.value.copy(first ? camera.matrixWorldInverse : viewNow.value)
  now.value.copy(m); viewNow.value.copy(camera.matrixWorldInverse)
  first = false
}

/** Honest motion vectors for things the renderer cannot follow by itself: both arguments are world positions of a vertex. */
export function motion(at: any, was: any) {
  const a = varying(now.mul(vec4(at, 1))), b = varying(before.mul(vec4(was, 1)))
  const dz = varying(viewNow.mul(vec4(at, 1)).z.sub(viewBefore.mul(vec4(was, 1)).z))
  return mrt({ velocity: vec3(a.xy.div(a.w).sub(b.xy.div(b.w)), dz) })
}
