import * as THREE from 'three/webgpu'
import { Fn, abs, dot, exp, max, mx_noise_float, positionLocal, positionPrevious, positionWorld, screenUV, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import type { Stage } from '@core/stage'
import { FAR, GLASS, MIRROR } from './dims.ts'

/**
 * The dark window. Two honest pictures laid over each other: the city behind the glass, and the lit car reflected in
 * front of it, drawn from the far side of the pane. The glass itself only shows where someone has touched it.
 */
export function mirror(st: Stage, city: { texture: THREE.Texture }) {
  const { renderer, scene, camera } = st
  const target = new THREE.RenderTarget(960, 600, { type: THREE.HalfFloatType, samples: 4 })
  const eye = new THREE.PerspectiveCamera()
  eye.layers.mask = 1 | (1 << GLASS)
  const strength = uniform(0.72), here = uniform(0)
  const pane = new THREE.MeshBasicNodeMaterial()
  pane.name = 'pane'; pane.side = THREE.DoubleSide
  // Where the two of you sit in the picture: your head and theirs, each with a chest under it. x, y, then the chest's x, y.
  const you = uniform(new THREE.Vector4()), her = uniform(new THREE.Vector4()), size = uniform(new THREE.Vector2(1.6, 0.1)), grain: any = uniform(new THREE.Vector2(0.001, 0.0016)), faces = { hers: new THREE.Vector3(0.3, 1.05, -0.2) }
  const picture = texture(target.texture), look = uniform(new THREE.Matrix4())
  // Nothing on the glass stands still the way the glass does, so tell the temporal filter it has no past here.
  pane.positionNode = Fn(() => { positionPrevious.assign((positionLocal as any).add(vec3(1e4, 0, 0))); return positionLocal })()
  pane.colorNode = Fn(() => {
    const w: any = positionWorld
    // Where this point of the pane sat in the picture when it was taken: that keeps it nailed down between takings.
    const clip: any = look.mul(vec4(w, 1)), at = vec2(clip.x.div(clip.w).mul(0.5).add(0.5), clip.y.div(clip.w).mul(-0.5).add(0.5))
    const smear = mx_noise_float(w.mul(vec3(3.1, 2.2, 1))).mul(0.5).add(0.5)
    const fine = mx_noise_float(w.mul(vec3(40, 9, 1))).mul(0.5).add(0.5)
    // a forehead leaned here once, and a sleeve wiped a window in the fog
    const brow = exp(dot(w.xy.sub(vec2(0.52, 1.22)).mul(vec2(9, 7)), w.xy.sub(vec2(0.52, 1.22)).mul(vec2(9, 7))).negate())
    const edge = smoothstep(0.17, 0.0, w.y.sub(0.98)).add(smoothstep(0.1, 0, abs(w.x.sub(0.16)).negate().add(0.68)).mul(0.6))
    const haze = smear.mul(fine).mul(0.03).add(brow.mul(0.05).mul(fine.mul(0.6).add(0.4))).add(edge.mul(0.045)).add(0.006)
    const wave = vec2(mx_noise_float(w.mul(4)), mx_noise_float(w.mul(4).add(7))).mul(0.0012)
    const back = texture(city.texture, screenUV.add(wave)).rgb
    // Glass is a little softer than what it shows. Behind it, double glazing: a second pair of people, fainter and further out of focus.
    const soft = (p: any, k: number): any => [[-k, -k], [k, -k], [-k, k], [k, k]].map(([x, y]) => picture.sample(p.add(grain.mul(vec2(x, y)))).rgb).reduce((a: any, b: any) => a.add(b)).mul(0.25)
    const lit = soft(at.add(wave), 0.7).mul(0.87).add(soft(at.add(wave).add(vec2(0.0042, -0.002)), 2.6).mul(0.13)).mul(strength).mul(here)
    // The eye finds faces before lights, so lights give way: a little to whatever is bright, a lot to the two of you.
    const body = (b: any) => {
      const stretch = vec2(size.x, 1), a: any = at.sub(b.xy).mul(stretch), d: any = b.zw.sub(b.xy).mul(stretch)
      const off = a.sub(d.mul(dot(a, d).div(dot(d, d).max(1e-5)).clamp(0, 1))).div(size.y)
      return exp(dot(off, off).negate())
    }
    const kind = dot(lit, vec3(0.3, 0.6, 0.1)).mul(2.4).clamp(0, 1).mul(0.45).oneMinus().mul(max(body(you), body(her)).mul(0.93).mul(here).oneMinus())
    const room = vec3(1, 0.8, 0.56).mul(haze).mul(0.55)
    return vec4(back.mul(0.92).mul(kind).add(lit).add(room), 1)
  })()
  // The window behind you is only ever seen inside the reflection, so it borrows the city and nothing else.
  const behind = new THREE.MeshBasicNodeMaterial()
  behind.name = 'behind'; behind.side = THREE.DoubleSide
  behind.colorNode = texture(city.texture, vec2((positionWorld as any).x.mul(0.22).add(0.5).fract(), (positionWorld as any).y.sub(0.97).mul(0.75).add(0.5))).rgb.mul(0.9)

  const n = new THREE.Vector3(0, 0, 1), q = new THREE.Vector3(), fwd = new THREE.Vector3(), up = new THREE.Vector3()
  let skip = false, open = false, warming = false, shown = false, w0 = 960, h0 = 600
  const place = () => {
    camera.updateMatrixWorld()
    q.setFromMatrixPosition(camera.matrixWorld)
    eye.position.set(q.x, q.y, 2 * MIRROR - q.z)
    fwd.set(0, 0, -1).applyQuaternion(camera.quaternion).reflect(n)
    up.set(0, 1, 0).applyQuaternion(camera.quaternion).reflect(n)
    eye.up.copy(up)
    eye.lookAt(q.copy(eye.position).add(fwd))
    eye.fov = camera.fov
    eye.aspect = camera.aspect
    eye.near = 0.9
    eye.far = 14
    eye.updateProjectionMatrix()
    eye.updateMatrixWorld()
    look.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)
    const spot = (to: THREE.Vector4, x: number, y: number, z: number) => {
      const a = up.set(x, y, z).applyMatrix4(look.value); to.x = a.x * 0.5 + 0.5; to.y = 0.5 - a.y * 0.5
      const b = up.set(x, y - 0.34, z).applyMatrix4(look.value); to.z = b.x * 0.5 + 0.5; to.w = 0.5 - b.y * 0.5
    }
    spot(you.value, camera.position.x, camera.position.y + 0.06, camera.position.z); spot(her.value, faces.hers.x, faces.hers.y + 0.02, faces.hers.z)
    size.value.set(eye.aspect, 0.2 / (2 * Math.tan((eye.fov * Math.PI) / 360) * Math.abs(eye.position.z - camera.position.z)))
  }
  const fit = () => { target.setSize(w0, h0); grain.value.set(1 / w0, 1 / h0) }
  st.resize((w, h) => {
    const s = Math.min(1, 1000 / Math.max(w, h))
    w0 = Math.round(w * s); h0 = Math.round(h * s)
    if (!warming) fit()
  })
  return {
    pane, behind, strength, faces, camera: eye,
    /** Called around the drawing of the reflection. */
    around: (_on: boolean) => {},
    /**
     * The reflection is a second picture of the whole car and needs its own shaders, which on a first visit take as long
     * as everything else together. So they compile once the car is on the screen, and then the two of you come up in the glass.
     */
    async warm() {
      const culled: THREE.Object3D[] = [], was = renderer.getRenderTarget()
      scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o) } })
      place()
      warming = true   // a new size would throw the compiling away
      renderer.setRenderTarget(target)
      const done = renderer.compileAsync(scene, eye)
      renderer.setRenderTarget(was)
      for (const o of culled) o.frustumCulled = true
      try { await done } catch (e) { console.warn('[shoulder] the reflection compiles as it is drawn', e) }
      warming = false
      fit()
      open = true
    },
    get settled() { return here.value === 1 },
    /** After the camera has moved, before the picture is drawn. */
    update() {
      skip = !skip
      if (shown) here.value = Math.min(1, here.value + st.dt / 1.4)
      // Not in the stage's hidden first frame either: shadows drawn from here would compile one at a time.
      if (!open || st.frame < 2 || (skip && st.frame > 10)) return
      place()
      const was = renderer.getRenderTarget()
      renderer.setRenderTarget(target)
      this.around(true)
      renderer.render(scene, eye)
      this.around(false)
      renderer.setRenderTarget(was)
      shown = true
    },
  }
}
void FAR
