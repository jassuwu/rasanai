import { Fn, dot, float, floor, fract, length, mix, mx_noise_float, screenCoordinate, screenUV, sin, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { reducedMotion } from '@core/stage'

/**
 * The arm that has gone to sleep. It stays in the corner where the arm is: colour drains there, the picture goes to
 * fine sand, and every grain twinkles at its own slow pace. It flares when you move, as it does.
 */
export function needles() {
  const amount = uniform(0), flare = uniform(0), dim = uniform(0)
  const pass = (color: any, g: { time: any }) => Fn(() => {
    const c = color.rgb.toVar()
    const reach = amount.mul(0.5).add(flare.mul(0.2).mul(amount))
    // creeping front, uneven as frost
    const wander = mx_noise_float(vec2(screenUV.x.mul(3.2), screenUV.y.mul(2.6)).add(g.time.mul(0.03))).mul(0.16)
    const from = length(vec2(screenUV.x.oneMinus().mul(0.95), screenUV.y.oneMinus().mul(0.8))).add(wander)
    const in_ = smoothstep(reach.mul(1.25), reach.mul(0.35).sub(0.02), from).mul(smoothstep(0, 0.08, amount)).toVar()
    const cell = floor(screenCoordinate.xy.div(2)), h = fract(sin(dot(cell, vec2(12.9898, 78.233))).mul(43758.5453)), h2 = fract(h.mul(917.31))
    const pulse = sin(g.time.mul(h2.mul(4.5).add(1.6)).add(h.mul(40))).mul(0.5).add(0.5)
    const prick = smoothstep(float(0.93).sub(flare.mul(0.045)), 1, h).mul(pulse.mul(pulse))
    const light = dot(c, vec3(0.3, 0.6, 0.1)), grey = vec3(light), seen = light.mul(3).add(0.12).min(1)   // in the dark there is less to see it with
    const sand = h2.sub(0.5).mul(0.07).mul(seen)
    const numb = mix(c, grey.mul(vec3(0.95, 0.98, 1.06)), 0.45).add(sand.mul(flare.mul(0.5).add(0.6)))
    const lit = numb.add(vec3(1, 0.96, 0.9).mul(prick).mul(flare.mul(0.3).add(0.2)).mul(seen.mul(0.7).add(0.3)).mul(reducedMotion ? 0.4 : 1))
    return vec4(mix(c, lit, in_.mul(0.85)).mul(dim.mul(0.8).oneMinus()), 1)
  })()
  return { amount, flare, dim, pass }
}
