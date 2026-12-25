// The last loop has closed: light sets off from there and runs along the line itself, both ways at once, over every
// crossing, until the two ends meet. It is one line, and this is the moment one sees it.
import * as THREE from 'three/webgpu'
import { attribute, dot, positionGeometry, smoothstep, step, texture, uniform, varying, vec4 } from 'three/tsl'
import { HALF } from './flour'
import type { Grains } from './grains'
import type { Kolam } from './pulli'

const RES = 1024, MOST = 6000, LAST = 4
/** seconds until it has been everywhere */
const RUN = 2

export interface Course {
  start(k: Kolam, x: number, z: number): void
  update(dt: number, grains: Grains): void
  /** how brightly the line shines at this place in the field */
  glow(uv: any): any
}

export function makeCourse(renderer: THREE.WebGPURenderer): Course {
  // when the light gets to each place, written once: 1 is at once, 0 is never
  const target = new THREE.RenderTarget(RES, RES, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false })
  target.texture.colorSpace = THREE.NoColorSpace
  const quad = new THREE.InstancedBufferGeometry()
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  quad.setIndex([0, 1, 2, 0, 2, 3])
  const at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3)
  quad.setAttribute('at', at)
  quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10)
  const m = new THREE.NodeMaterial(), a: any = attribute('at', 'vec3'), p: any = a.xy.add((positionGeometry as any).xy.mul(0.0075)).div(HALF), q: any = varying((positionGeometry as any).xy)
  m.vertexNode = vec4(p.x, p.y.negate(), 0, 1)
  m.fragmentNode = vec4((varying(a.z) as any).mul(step(dot(q, q), 1)), 0, 0, 1)
  m.depthTest = m.depthWrite = false
  m.transparent = true
  m.side = THREE.DoubleSide
  m.blending = THREE.CustomBlending
  m.blendEquation = m.blendEquationAlpha = THREE.MaxEquation
  m.blendSrc = m.blendDst = m.blendSrcAlpha = m.blendDstAlpha = THREE.OneFactor
  const mesh = new THREE.Mesh(quad, m), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  mesh.frustumCulled = false

  const clock = uniform(-1), picture: any = texture(target.texture)
  let kolam: Kolam | null = null, from: number[] = [], ready = false
  const draw = (n: number) => {
    const old = renderer.getRenderTarget(), auto = renderer.autoClear
    renderer.setClearColor(0, 0); renderer.setRenderTarget(target); renderer.autoClear = false; renderer.clear()
    quad.instanceCount = n; at.needsUpdate = true
    renderer.render(mesh, flat)
    renderer.setRenderTarget(old); renderer.autoClear = auto
  }
  return {
    start(k, x, z) {
      let n = 0
      kolam = k
      from = k.strands.map((s) => {
        const len = s.length / 4
        let near = 9, best = 0
        for (let i = 0; i < len; i++) { const d = (s[i * 4] - x) ** 2 + (s[i * 4 + 1] - z) ** 2; if (d < near) { near = d; best = i } }
        for (let i = 0; i < len && n < MOST; i++, n++) {
          const off = Math.abs(i - best), way = Math.min(off, len - off) / (len / 2)
          at.setXYZ(n, s[i * 4], s[i * 4 + 1], 1 - (way * RUN) / LAST)
        }
        return best
      })
      draw(n)
      clock.value = 0; ready = true
    },
    update(dt, grains) {
      // drawn once behind the title, so that nothing has to be compiled when it matters
      if (!ready) { ready = true; draw(1) }
      if (clock.value < 0) return
      clock.value += dt
      if (clock.value > LAST + 4) { clock.value = -1; return }
      if (clock.value > RUN) return
      kolam!.strands.forEach((s, n) => {
        const len = s.length / 4, step = Math.round((clock.value / RUN) * (len / 2))
        for (const d of [-1, 1]) for (let g = 0; g < 4; g++) {
          const i = (((from[n] + d * (step - Math.floor(Math.random() * 14))) % len) + len) % len * 4, u = (Math.random() - 0.5) * 0.004
          grains.add(s[i] - s[i + 3] * u, 0.0014, s[i + 1] + s[i + 2] * u, s[i + 2] * d * 0.12 + (Math.random() - 0.5) * 0.06, 0.12 + Math.random() * 0.26, s[i + 3] * d * 0.12 + (Math.random() - 0.5) * 0.06, 0.0002 + Math.random() * 0.0002, 0.1)
        }
      })
    },
    glow(uv) {
      const v = picture.sample(uv).level(0).r, age = (clock as any).sub(v.oneMinus().mul(LAST))
      return step(0.02, v).mul(smoothstep(0, 0.035, age)).mul(age.max(0).mul(-3.4).exp().add(age.max(0).mul(-0.8).exp().mul(0.16))).mul(step(0, clock))
    },
  }
}
