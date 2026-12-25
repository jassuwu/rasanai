// Everything the next staircase needs from the graphics card, asked for while you are still on this one.
import type * as THREE from 'three/webgpu'
import type { Stage } from '@core/stage'

/** Far under the floor: drawn, and seen by nobody. */
const BELOW = 400

/**
 * Draws a group once where it cannot be seen. Its shaders compile in the background instead of in the first frame that
 * needs them. In the dark it all goes at once, in the light one piece per frame, so that no frame is late for it.
 */
export function ahead(st: Stage, dark: () => boolean) {
  const pipes = (st.renderer as any)._pipelines
  return async (group: THREE.Group, drawn: () => void) => {
    if (!pipes?.getForRender) return drawn()
    const pieces: THREE.Object3D[] = [], culled: THREE.Object3D[] = []
    group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { pieces.push(o); if (o.frustumCulled) { o.frustumCulled = false; culled.push(o) } } })
    for (const o of pieces) o.visible = false
    const asked: Promise<void>[] = []
    const get = pipes.getForRender
    pipes.getForRender = (what: unknown, promises: Promise<void>[] | null = null) => get.call(pipes, what, promises ?? asked)
    group.position.y -= BELOW
    st.scene.add(group)
    let shown = 0, rest = 2
    await new Promise<void>((done) => {
      const off = st.tick(() => {
        if (shown === pieces.length) { if (--rest < 0) { off(); done() } return }
        const until = dark() ? pieces.length : shown + 1
        while (shown < until) pieces[shown++].visible = true
      }, 997)
    })
    pipes.getForRender = get
    st.scene.remove(group)
    group.position.y += BELOW
    for (const o of culled) o.frustumCulled = true
    drawn()
    await Promise.all(asked)
  }
}
