import * as THREE from 'three/webgpu'
import { picture } from '@core/picture'

// This began here and now lives in the shared code, where every world uses it. It also hands the small files back by itself.
export { unpack, unpacked } from '@core/picture'

/** One of the small cloth pictures from bake/pictures.ts. `relief` holds the slope in red and green and the roughness in blue. */
export async function cloth(name: string, relief = false) {
  const t = await picture(`${import.meta.env.BASE_URL}worlds/shoulder/cloth/${name}${relief ? '-relief' : ''}.jpg`)
  t.name = name
  t.colorSpace = relief ? THREE.NoColorSpace : THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}
