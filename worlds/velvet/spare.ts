import type * as THREE from 'three/webgpu'
import { If } from 'three/tsl'

/**
 * Every light is written into every material, and a dark one costs as much as a bright one: all afternoon the whole
 * picture would look up the shadows of a lamp that is off, and all evening those of the sun. A light that carries
 * `userData.on` is skipped where it is not. Before the shaders are made, or not at all.
 */
export function spare(root: THREE.Object3D) {
  root.traverse((o) => {
    const has = (o as THREE.Mesh).material
    if (has) for (const m of Array.isArray(has) ? has : [has]) skip(m)
  })
}
const done = new WeakSet<THREE.Material>()
function skip(m: any) {
  if (done.has(m) || !m.setupLightingModel) return
  done.add(m)
  const made = m.setupLightingModel
  m.setupLightingModel = function (builder: any) {
    const model = made.call(this, builder)
    if (!model?.direct || model.spare) return model
    const direct = model.direct
    model.spare = true
    model.direct = function (light: any, b: any) {
      const on = light.lightNode?.light?.userData.on
      if (on) If(on, () => { direct.call(this, light, b) })
      else direct.call(this, light, b)
    }
    return model
  }
}
