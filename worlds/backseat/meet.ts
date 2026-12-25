import * as THREE from 'three/webgpu'
import { cloth } from './cloth.ts'
import { dress, plain, put } from './stuff.ts'

/** One crumb of every material that only turns up later, so that each is compiled with the rest and none in the middle of the night. */
export function crumbs(): THREE.Group {
  const g = new THREE.Group(), shape = plain(new THREE.PlaneGeometry(0.001, 0.001)), any = dress({ color: '#000000' })
  { const m = cloth.house; const c = put(new THREE.Mesh(shape), m, any); c.castShadow = c.receiveShadow = true; c.frustumCulled = false; g.add(c) }
  g.position.set(0, -3, 0)
  return g
}

/**
 * Hands things to the graphics card a few at a time, far below the road where nobody looks. Whatever is in `groups` is hidden before
 * and after: shapes, pictures and all are up there by the time they are needed.
 */
export async function meet(renderer: any, groups: THREE.Object3D[]) {
  const frame = () => new Promise((f) => requestAnimationFrame(f))
  for (const g of groups) {
    const list: THREE.Mesh[] = []
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible) list.push(o as THREE.Mesh) })
    const pictures = new Set<THREE.Texture>()
    for (const m of list) for (const t of [m.userData.worn?.map, m.userData.worn?.normal, m.userData.out?.map, m.userData.map]) if (t) pictures.add(t)
    for (const t of pictures) { if (seen.has(t)) continue; seen.add(t); renderer.initTexture(t); await frame() }
    // Somebody may need it already: then it is met the ordinary way.
    if (g.visible) continue
    const y = g.position.y, culled = list.map((m) => m.frustumCulled)
    for (const m of list) { m.visible = false; m.frustumCulled = false }
    g.position.y = y - 900; g.visible = true
    for (let i = 0; i < list.length; i += 3) { const few = list.slice(i, i + 3); for (const m of few) m.visible = true; await frame(); await frame(); for (const m of few) m.visible = false }
    g.visible = false; g.position.y = y
    list.forEach((m, i) => { m.visible = true; m.frustumCulled = culled[i] })
  }
}
const seen = new Set<THREE.Texture>()
