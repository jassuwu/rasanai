// The five skin maps, shared by every hand on the page. tools/hand/bake.ts writes them.
//   micro   height of ridges, skin lattice and pores     (v - .5) * 160 um
//   relief  height of creases and knuckle folds          (v - .9) * 0.7 mm
//   cavity  how deep a point sits in its neighbourhood   .5 is level
//   tone    r melanin / 2, g blood / 2.5, b vein height * 0.34 mm
//   wear    r oil, g follicle mounds, b friction ridge mask
import * as THREE from 'three/webgpu'
import { picture } from '../picture.ts'

const NAMES = ['micro', 'relief', 'cavity', 'tone', 'wear'] as const
export type SkinMaps = Record<(typeof NAMES)[number], THREE.Texture>
let shared: Promise<SkinMaps> | null = null

export const loadMaps = () => (shared ??= Promise.all(NAMES.map(async (n) => {
  const t = await picture(`/lib/hand/${n}.webp`)
  t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8
  if (n !== 'micro') t.format = THREE.RGBAFormat
  return [n, t] as const
})).then((all) => Object.fromEntries(all) as SkinMaps))
