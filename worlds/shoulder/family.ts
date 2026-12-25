import * as THREE from 'three/webgpu'
import { texture, uniform } from 'three/tsl'

/**
 * Materials that are the same but for their numbers. three writes a shader out for every set of nodes, also when the text
 * comes out the same, so a family shares one set. What differs lies in `userData` and is looked up for whichever is drawn.
 */
const nodes = new Map<string, Record<string, unknown>>()

export function family<M extends THREE.Material>(name: string, m: M, own: Record<string, unknown>, build: () => Record<string, unknown>): M {
  if (!nodes.has(name)) nodes.set(name, build())
  Object.assign(m, nodes.get(name))
  m.userData = own
  return m
}

/** A number, colour or vector of the material being drawn. */
export const its = (key: string, start: any): any => (uniform(start) as any).onObjectUpdate((f: any) => f.material.userData[key])

/** A picture of the material being drawn. */
export const itsPicture = (key: string, start: THREE.Texture, at: any): any => (texture(start, at) as any).onObjectUpdate((f: any) => f.material.userData[key])
