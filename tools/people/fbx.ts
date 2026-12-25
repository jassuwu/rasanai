// three's FBXLoader wants a document only to create <img> tags for textures we never use.
;(globalThis as any).document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) }
import * as THREE from 'three'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'

export { THREE }
export async function readFbx(file: string): Promise<THREE.Group> {
  const { warn, log } = console
  console.warn = console.log = () => {}
  try {
    const g = new FBXLoader().parse(await Bun.file(file).arrayBuffer(), '')
    g.updateMatrixWorld(true)
    return g
  } finally {
    Object.assign(console, { warn, log })
  }
}
