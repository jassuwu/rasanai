// For the fifth of a second in which the eyes cannot hold on to anything: the picture drags, more at the edges.
import type * as THREE from 'three/webgpu'
import { float, screenUV, uniform, vec2 } from 'three/tsl'

export function smear() {
  const amount = uniform(0)
  return {
    pass(color: any) {
      if (!color.sample) return color
      const off = screenUV.sub(0.5)
      const pull = vec2(off.x.mul(0.05), off.y.mul(0.09).add(0.035)).mul(amount).mul(off.length().mul(1.5).add(0.25))
      let sum: any = color.sample(screenUV).rgb.mul(1.6)
      let total = 1.6
      for (const k of [-1, -0.66, -0.33, 0.33, 0.66, 1]) { const w = 1 - Math.abs(k) * 0.45; sum = sum.add(color.sample(screenUV.add(pull.mul(k)).clamp(0.001, 0.999)).rgb.mul(w)); total += w }
      return sum.div(float(total))
    },
    set(v: number, _c: THREE.Camera) { amount.value = Math.max(0, v) },
  }
}
