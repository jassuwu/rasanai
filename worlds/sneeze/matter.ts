import * as THREE from 'three/webgpu'
import { attribute, dot, max, modelWorldMatrix, mx_noise_float, normalWorld, positionGeometry, positionLocal, positionWorld, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { motion } from './motion.ts'
import { SUN, oldGlass, sun, sunMask } from './sun.ts'

// A shader is compiled again for every number written into it, and a first visit pays for each. So everything small in
// this room shares two of them, and what makes a page a page or a beak a beak arrives as uniforms and pictures.

let blank: THREE.Texture | null = null
const white = () => {
  if (blank) return blank
  blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.colorSpace = THREE.SRGBColorSpace; blank.needsUpdate = true
  return blank
}

/** Print, paint, cloth, feathers. `grit` roughens the colour, in patches of 1/`fine` metres. */
export function plain(o: { map?: THREE.Texture; color?: THREE.ColorRepresentation; rough?: number; grit?: number; fine?: number }) {
  const m = new THREE.MeshStandardNodeMaterial({ map: o.map ?? white(), color: o.color ?? '#fff', roughness: o.rough ?? 0.8, side: THREE.DoubleSide })
  const amount = uniform(o.grit ?? 0), scale = uniform(o.fine ?? 200)
  m.colorNode = vec4(texture(m.map!, uv()).rgb.mul(uniform(m.color)).mul(mx_noise_float(positionLocal.mul(scale)).mul(amount).add(1)), 1)
  return m
}

/** Paper with the light coming through it as well as onto it. Its geometry must carry `prev`, kept up with `follow`. */
export function leaf(front: THREE.Texture, back: THREE.Texture, through = 0.3) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.86, side: THREE.DoubleSide })
  const f = texture(front, uv()).rgb, b = texture(back, uv().mul(vec2(-1, 1)).add(vec2(1, 0))).rgb
  m.colorNode = f.mul(mx_noise_float(positionWorld.mul(900)).mul(0.03).add(1))
  const behind = max(dot(normalWorld, vec3(SUN.x, SUN.y, SUN.z)).negate(), 0)
  const light = sunMask(positionWorld, 0).mul(oldGlass(positionWorld)).mul(sun.power)
  m.emissiveNode = vec3(1, 0.74, 0.44).mul(f.mul(0.55).add(b.mul(0.45))).mul(behind).mul(light).mul(uniform(through / Math.PI))
  m.mrtNode = motion(modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz, attribute('prev', 'vec3') as any)
  return m
}

/** Remembers where every corner of a leaf is in the room. Call it before moving the leaf. */
export function follow(mesh: THREE.Mesh) {
  const g = mesh.geometry, P = g.attributes.position.array as Float32Array, e = mesh.matrixWorld.elements
  let prev = g.attributes.prev as THREE.BufferAttribute
  if (!prev) { prev = new THREE.BufferAttribute(new Float32Array(P.length), 3); g.setAttribute('prev', prev) }
  const O = prev.array as Float32Array
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2]
    O[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; O[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; O[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]
  }
  prev.needsUpdate = true
}

/** Geometry without a colour of its own would make the wood compile a second time. */
export function toned(g: THREE.BufferGeometry, tone = 1) {
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(tone), 3))
  return g
}
