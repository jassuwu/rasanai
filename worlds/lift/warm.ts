import * as THREE from 'three/webgpu'
import type { Stage } from '@core/stage'

/**
 * Shaders made before they are needed. The first draw of anything new otherwise stops the whole lift for seconds on a
 * first visit. It learns which passes there are by listening while the stage compiles its opening view, then puts anything
 * else through the same ones while the title is up.
 */
export function warmer(st: Stage, opening: () => THREE.Object3D[]) {
  const r = st.renderer as any, real = r.compileAsync as (...x: unknown[]) => Promise<void>
  const kinds: { target: unknown; mrt: unknown; context: unknown; glass: boolean }[] = []
  // sees every layer: your own body is only ever in the steel
  const eye = st.camera.clone()
  eye.layers.enableAll()
  const queue: { o: THREE.Object3D; done: () => void }[] = []
  let running = false

  /** Hidden things are shown to the compiler and to nobody else: it makes its list before it first waits. */
  function compile(o: THREE.Object3D) {
    const hidden: THREE.Object3D[] = [], culled: THREE.Object3D[] = []
    o.traverse((c) => { if (!c.visible) { hidden.push(c); c.visible = true } if (c.frustumCulled) { culled.push(c); c.frustumCulled = false } })
    o.updateMatrixWorld()
    const p = real.call(r, o, eye, st.scene)
    for (const c of hidden) c.visible = false
    for (const c of culled) c.frustumCulled = true
    return p
  }
  async function run() {
    if (running) return
    running = true
    for (let job = queue.shift(); job; job = queue.shift()) {
      for (const k of kinds) {
        const target = r.getRenderTarget(), mrt = r.getMRT(), context = r.contextNode, glass = r.transparent
        r.setRenderTarget(k.target); r.setMRT(k.mrt); r.contextNode = k.context; r.transparent = k.glass
        const p = compile(job.o)
        r.setRenderTarget(target); r.setMRT(mrt); r.contextNode = context; r.transparent = glass
        await p.catch((e) => console.warn('lift: ' + e))
      }
      job.done()
    }
    running = false
  }
  r.compileAsync = (scene: THREE.Object3D, ...more: unknown[]) => {
    if (scene !== st.scene) return real.call(r, scene, ...more)
    kinds.push({ target: r.getRenderTarget(), mrt: r.getMRT(), context: r.contextNode, glass: r.transparent })
    const main = real.call(r, scene, ...more)
    return Promise.all([main, ...opening().map(compile)])
  }
  return {
    heard() { delete r.compileAsync },
    /** One thing at a time, so that the title stays smooth. `soon` goes to the front of the queue. */
    prepare(o: THREE.Object3D, soon = false) {
      return new Promise<void>((done) => { queue[soon ? 'unshift' : 'push']({ o, done }); void run() })
    },
  }
}
export type Warmer = ReturnType<typeof warmer>
