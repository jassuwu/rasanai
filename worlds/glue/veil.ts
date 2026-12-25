// The shadow of something you can see through: seen from the sun, how much light each layer of film lets by, and how
// high it is. Whatever lies further along the light is dimmed by it, softer the further it has fallen.
import * as THREE from 'three/webgpu'
import { Fn, attribute, dot, float, mix, normalWorld, positionLocal, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl'
import type { FilmMesh } from './filmMesh'
import { SUN } from './room'

const SPAN = 0.17, FAR = 0.6

export function makeVeil(renderer: THREE.WebGPURenderer) {
  const rt = new THREE.RenderTarget(900, 900, { type: THREE.HalfFloatType, depthBuffer: false })
  const cam = new THREE.OrthographicCamera(-SPAN, SPAN, SPAN, -SPAN, 0.01, FAR)
  const scene = new THREE.Scene()
  scene.background = null
  const matrix = uniform(new THREE.Matrix4())
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthTest: false, depthWrite: false }) as any
  m.blending = THREE.CustomBlending
  m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.DstColorFactor; m.blendDst = THREE.ZeroFactor
  m.blendEquationAlpha = THREE.MinEquation; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneFactor
  const s: any = varying(attribute('film', 'vec4'), 'vVeil')
  const face = dot(normalWorld, vec3(SUN.x, SUN.y, SUN.z)).abs()
  // Edge on, it stops nearly everything; a rim or a fold draws a line.
  const loss = float(0.1).add(s.x.mul(0.05)).add(smoothstep(0.6, 1, s.z).mul(0.16)).add(face.oneMinus().pow(3).mul(0.55))
  const depth: any = (varying as any)((matrix as any).mul(vec4(positionLocal as any, 1)).z, 'vVeilDepth')
  m.colorNode = mix(vec3(1), vec3(0.2, 0.13, 0.08), loss.clamp(0, 0.9))
  m.opacityNode = depth
  const meshes = new Map<THREE.BufferGeometry, THREE.Mesh>()

  const shade: any = Fn(([w]: any) => {
    const c = (matrix as any).mul(vec4(w, 1)).toVar()
    const at = vec2(c.x.mul(0.5).add(0.5), float(0.5).sub(c.y.mul(0.5)))
    const first: any = texture(rt.texture, at)
    const fall = c.z.sub(first.a).max(0).mul(FAR)
    const r = fall.mul(0.028).add(0.0006).div(SPAN * 2)
    const sum = vec3(0).toVar()
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047 + 0.3, k = i % 2 ? 1 : 0.55
      const t: any = texture(rt.texture, at.add(vec2(Math.cos(a) * k, Math.sin(a) * k).mul(r)))
      sum.addAssign(mix(vec3(1), t.rgb, smoothstep(0.0006, 0.0022, c.z.sub(t.a).mul(FAR))))
    }
    const inside = smoothstep(1, 0.94, c.x.abs()).mul(smoothstep(1, 0.94, c.y.abs()))
    return mix(vec3(1), sum.div(6), inside)
  })

  const old = new THREE.Color()
  const mid = new THREE.Vector3(0.02, 0.03, -0.02)
  return {
    shade,
    /** Anything given this will be dimmed under the film. */
    under(material: any, where: any) {
      const before = material.receivedShadowNode
      material.receivedShadowNode = Fn(([shadow]: any) => (before ? before(shadow) : shadow).mul(shade(where)))
    },
    render(films: { mesh: FilmMesh }[]) {
      cam.position.copy(mid).addScaledVector(SUN, FAR * 0.5); cam.lookAt(mid); cam.updateMatrixWorld(true); cam.updateProjectionMatrix()
      matrix.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
      const seen = new Set<THREE.BufferGeometry>()
      for (const f of films) for (const g of [f.mesh.off.geometry]) {
        seen.add(g)
        if (!meshes.has(g)) { const q = new THREE.Mesh(g, m); q.frustumCulled = false; scene.add(q); meshes.set(g, q) }
      }
      for (const [g, q] of meshes) if (!seen.has(g)) { scene.remove(q); meshes.delete(g) }
      renderer.getClearColor(old as any)
      const alpha = renderer.getClearAlpha(), was = renderer.getRenderTarget()
      renderer.setRenderTarget(rt); renderer.setClearColor(0xffffff, 1); renderer.clear()
      const auto = renderer.autoClear; renderer.autoClear = false
      renderer.render(scene, cam)
      renderer.autoClear = auto; renderer.setRenderTarget(was); renderer.setClearColor(old, alpha)
    },
  }
}
