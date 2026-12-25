import type * as THREE from 'three/webgpu'
import type { Stage } from '@core/stage'
import type { Planar } from './planar'

/** The stage compiles what the eye sees. This is the same for what the wet floor and the mirror see. */
export async function reflections(st: Stage, p: Planar) {
  const { renderer, scene } = st, old = renderer.getRenderTarget(), was = p.hide.map((o) => o.visible)
  for (const o of p.hide) o.visible = false
  renderer.setRenderTarget(p.target)
  const done = renderer.compileAsync(scene, p.camera)
  renderer.setRenderTarget(old)
  p.hide.forEach((o, i) => { o.visible = was[i] })
  await done
}

/**
 * Your own hands come up a moment after the door is locked, and must not make the picture stumble when they do. While the
 * title is up they are compiled, and drawn for a few frames under the floor.
 */
export async function later(st: Stage, show: (v: boolean) => void, things: THREE.Object3D[], draw?: () => void) {
  const { renderer } = st, passes = new Set<any>(), find = (n: any) => { for (const q of [n, n?.passNode]) if (q?.isPassNode && q.compileAsync) passes.add(q) }
  const gi = st.gi; if (gi) { find(gi.depthNode); gi.normalNode?.traverse?.(find); gi.beautyNode?.traverse?.(find) }
  const loose: THREE.Object3D[] = []
  for (const t of things) { t.position.y -= 4; t.updateMatrixWorld(true); t.traverse((o) => { if (o.frustumCulled) { loose.push(o); o.frustumCulled = false } }) }
  show(true)
  const jobs: Promise<void>[] = []
  for (const q of passes) { const was = renderer.transparent; if (q.transparent === false) renderer.transparent = false; jobs.push(q.compileAsync(renderer)); renderer.transparent = was }
  show(false)
  // seen only while it is being drawn: the frames in between must not meet them before they are ready
  if (draw) jobs.push(st.before(() => { show(true); draw(); show(false) }))
  await Promise.all(jobs)
  show(true)
  await new Promise<void>((ok) => { let n = 0; const off = st.tick(() => { if (++n > 3) { off(); ok() } }, 999) })
  show(false)
  for (const o of loose) o.frustumCulled = true
  for (const t of things) t.position.y += 4
}
