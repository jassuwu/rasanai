import * as THREE from 'three/webgpu'
import { maps, type SurfaceOptions } from '@core/assets'

/** A photographed surface without the layers only varnish, glass and velvet need: a plainer shader, sooner compiled. */
export async function matter(id: string, o: SurfaceOptions = {}) {
  const m = await maps(id, { repeat: o.repeat })
  const s = new THREE.MeshStandardNodeMaterial({ map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, aoMap: m.aoMap, metalnessMap: m.metalnessMap ?? null, metalness: m.metalnessMap ? 1 : 0, roughness: o.roughness ?? 1 })
  if (o.tint) s.color.set(o.tint)
  return s
}
