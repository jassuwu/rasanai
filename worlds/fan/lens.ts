// The eye's own blur. Three things the stock one could not do here: sharp wires must not smear into the wall behind them, hair a few
// centimetres away has to melt over things that are in focus, and the blades (drawn as light, with no depth of their own) need to be focused on
// where they are, not where the curtain behind them is.
import * as THREE from 'three/webgpu'
import { Fn, Loop, abs, clamp, float, length, max, min, mix, normalize, rtt, select, smoothstep, uniform, uniformArray, uv, vec3, vec4 } from 'three/tsl'
import type { Stage } from '@core/stage'
import { RADIUS } from './blades.ts'

const TAPS = 46

export function lens() {
  const focus: any = uniform(1), open: any = uniform(16), reach: any = uniform(14), solid: any = uniform(1), texel: any = uniform(new THREE.Vector2())
  const eye: any = uniform(new THREE.Vector3(0, 0, 1)), corner: any = uniform(new THREE.Vector3()), across: any = uniform(new THREE.Vector3()), upward: any = uniform(new THREE.Vector3()), ahead: any = uniform(new THREE.Vector3(0, 0, -1))
  const M = new THREE.Matrix4(), v = new THREE.Vector3()
  const points = uniformArray(Array.from({ length: TAPS }, (_, i) => { const r = Math.sqrt((i + 0.6) / TAPS), a = i * 2.39996323; return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r) }))
  return {
    hdr(color: any, g: { viewZ: any }) {
      const at: any = uv()
      /** Signed blur radius in pixels: negative in front of the focus. */
      const coc = Fn(() => {
        const ray: any = normalize(corner.add(across.mul(at.x)).add(upward.mul(at.y.oneMinus())))
        const t = eye.z.div(ray.z.negate().max(1e-3))
        const hit = eye.xy.add(ray.xy.mul(t))
        const depth = t.mul(ray.dot(ahead))
        const seen = g.viewZ.negate()
        const on = smoothstep(RADIUS, RADIUS - 0.004, length(hit)).mul(smoothstep(0, 0.02, seen.sub(depth))).mul(solid)
        const d = mix(seen, depth, clamp(on, 0, 1)).max(0.03)
        return clamp(d.sub(focus).div(d).mul(open), reach.negate(), reach)
      })()
      const small: any = rtt(vec4(color.rgb, coc), null as any, null as any, { resolutionScale: 0.5 } as any)
      const gathered = Fn(() => {
        const c: any = small.sample(at).toVar()
        const sum = vec3(c.rgb).toVar(), n = float(1).toVar(), over = float(0).toVar()
        Loop({ start: 0, end: TAPS, type: 'int' }, ({ i }: any) => {
          const o: any = points.element(i)
          const d = length(o).mul(reach)
          const tap: any = small.sample(at.add(o.mul(reach).mul(texel)))
          // Something behind may only spread as far as this pixel is itself blurred. Something in front goes where it likes.
          const size = select(tap.a.greaterThan(c.a), min(abs(tap.a), abs(c.a).mul(1.6)), abs(tap.a))
          const m = smoothstep(d.sub(1.2), d.add(1.2), size)
          sum.addAssign(mix(sum.div(n), tap.rgb, m))
          n.addAssign(1)
          over.addAssign(m.mul(smoothstep(0, -2, tap.a)))
        })
        return vec4(sum.div(n), over.div(TAPS))
      })()
      const soft: any = rtt(gathered, null as any, null as any, { resolutionScale: 0.5 } as any)
      return Fn(() => {
        const s: any = soft.sample(at)
        const k = max(smoothstep(0.9, 2.6, abs(coc)), smoothstep(0.02, 0.3, s.a))
        return vec4(mix(color.rgb, s.rgb, k), 1)
      })()
    },
    /** `still` is how sharp the blades themselves should be. */
    set(st: Stage, headInverse: THREE.Matrix4, f: number, aperture: number, still: number) {
      const cam = st.camera, px = st.canvas.height / 720
      focus.value = f; solid.value = still
      open.value = aperture * px
      reach.value = 13 * px
      texel.value.set(1 / st.canvas.width, 1 / st.canvas.height)
      M.multiplyMatrices(headInverse, cam.matrixWorld)
      eye.value.setFromMatrixPosition(M)
      const tan = Math.tan((cam.fov * Math.PI) / 360), wide = tan * cam.aspect
      const turn = (x: number, y: number, z: number, out: THREE.Vector3) => out.copy(v.set(x, y, z)).transformDirection(M).multiplyScalar(Math.hypot(x, y, z))
      turn(-wide, -tan, -1, corner.value)
      turn(2 * wide, 0, 0, across.value)
      turn(0, 2 * tan, 0, upward.value)
      turn(0, 0, -1, ahead.value)
    },
  }
}
