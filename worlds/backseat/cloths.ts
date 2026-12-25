import * as THREE from 'three/webgpu'
import { picture } from '@core/picture'

/** Pictures of cloth, plaster and stone, cut down from the shared library to the size they are ever seen at. */
async function tile(name: string, colour: boolean) {
  const t = await picture(`/worlds/backseat/cloth/${name}.webp`)
  t.name = name
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}
export const colours = (name: string) => tile(name, true)
export const relief = (name: string) => tile(`${name}-nor`, false)
export async function both(name: string) {
  const [map, normalMap] = await Promise.all([colours(name), relief(name)])
  return { map, normalMap }
}
