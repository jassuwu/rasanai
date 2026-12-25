import * as THREE from 'three/webgpu'
import { texture, uv } from 'three/tsl'
import { model, surface, type SurfaceOptions } from '@core/assets'
import { picture } from '@core/picture'

type N = any
/**
 * Our own cut of the shared library: what somebody standing in a lift can see of a landing. The furniture has a quarter of
 * its pictures, the skies are only the piece behind each window. Made by `_study/pack.ts`; a tenth of the size.
 */
const OWN = '../../worlds/lift/'
export const thing = (id: string) => model(`${OWN}things/${id}`)
export async function ground(id: string, o: SurfaceOptions) {
  const m = await surface(`${OWN}grounds/${id}`, o)
  // nothing here is bare metal, and the loader only knows that of its own
  m.metalnessMap = null
  m.metalness = 0
  return m
}

const base = `${import.meta.env?.BASE_URL ?? '/'}worlds/lift/far/`
/** Brightness without a ceiling, unfolded from an ordinary picture. */
export async function farther(name: string) {
  const t = await picture(base + name + '.webp')
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = THREE.RepeatWrapping
  t.generateMipmaps = false
  t.minFilter = THREE.LinearFilter
  return (at: N = uv()): N => { const e: N = texture(t, at).rgb; return e.div((e.oneMinus() as N).max(0.008)) }
}
