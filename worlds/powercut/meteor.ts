// Two shooting stars an evening, at the same second for everybody on the site. Worked out from the clock alone.
import * as THREE from 'three/webgpu'
import { Fn, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, mix, positionLocal, screenSize, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl'
import { clamp, smooth } from '@core/feel'

const toward = (az: number, alt: number) => new THREE.Vector3(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt))
interface Fall { at: number; for: number; from: THREE.Vector3; to: THREE.Vector3; bright: number }
const FALLS: Fall[] = [
  { at: 58.4, for: 0.5, from: toward(-0.42, 0.98), to: toward(-0.2, 0.7), bright: 0.45 },
  { at: 86.2, for: 1.05, from: toward(0.42, 0.92), to: toward(-0.3, 0.52), bright: 1 },
]
/** Seconds the trail hangs on after the head has gone. */
const TRAIN = 1.3

export function meteor() {
  const g = new THREE.PlaneGeometry(1, 2, 24, 1)
  g.translate(0.5, 0, 0)
  const uFrom = uniform(new THREE.Vector3(0, 1, 0)), uTo = uniform(new THREE.Vector3(0, 1, -1)), uHead = uniform(0), uTail = uniform(0), uShow = uniform(0), uLeft = uniform(0)
  const m = new THREE.NodeMaterial() as any
  m.transparent = true; m.depthWrite = false; m.blending = THREE.AdditiveBlending; m.side = THREE.DoubleSide
  const k: any = varying(positionLocal.x), side: any = varying(positionLocal.y)
  m.vertexNode = Fn(() => {
    const at = (s: any): any => cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(cameraPosition.add((mix(uFrom as any, uTo as any, s) as any).normalize().mul(298)) as any, 1))
    const s: any = mix(uTail as any, uHead as any, positionLocal.x)
    const c: any = at(s).toVar(), n: any = at(s.add(0.02))
    const d: any = n.xy.div(n.w).sub(c.xy.div(c.w)).mul(screenSize).normalize()
    // a needle: nothing at the tail, a little over a pixel at the head
    c.xy.addAssign(vec2(d.y.negate(), d.x).mul(positionLocal.y).mul(positionLocal.x.mul(1.5).add(0.7)).mul(screenSize.y.div(900)).mul(2).div(screenSize).mul(c.w))
    return c
  })()
  m.fragmentNode = Fn(() => {
    const across = exp(side.mul(side).mul(-3)).sub(0.05).max(0)
    const head = smoothstep(0.86, 1, k).mul(uLeft.oneMinus()).mul(2.6)
    const tone = mix(vec3(0.62, 0.95, 0.86), vec3(1, 0.96, 0.88), k)
    return vec4(tone.mul(k.pow(1.6).mul(mix(1, 0.32, uLeft)).add(head)).mul(across).mul(uShow), 1)
  })()
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = -8
  return {
    mesh,
    step(t: number) {
      uShow.value = 0
      for (const f of FALLS) {
        const x = t - f.at
        if (x < 0 || x > f.for + TRAIN) continue
        const k = clamp(x / f.for), after = clamp((x - f.for) / TRAIN)
        ;(uFrom.value as THREE.Vector3).copy(f.from); (uTo.value as THREE.Vector3).copy(f.to)
        uHead.value = k; uTail.value = Math.max(0, k - 0.62) * (1 - after) + (k - 0.3) * after * 0.4
        uLeft.value = after > 0 ? 1 : 0
        uShow.value = 0.0085 * f.bright * smooth(k, 0, 0.35) * (1 - after) ** 2
      }
    },
  }
}
