import * as THREE from 'three/webgpu'
import { cameraPosition, clamp, dot, float, Fn, mix, normalWorld, positionWorld, smoothstep, vec2, vec3, vec4 } from 'three/tsl'
import type { Hand } from '@core/hand'
import { GLASS, HX, HY } from './place'

/**
 * The hand as the dark glass sees it. Four hundredths of its light come back, so this is a plain shape in the right
 * place with the light on the right side, and not the whole skin a second time.
 */
export function inTheGlass(hand: Hand, cuff: THREE.Mesh, picture: any, layer: number) {
  const paint = (r: number, g: number, b: number) => {
    const m = new THREE.NodeMaterial()
    m.fragmentNode = Fn(() => {
      const p: any = positionWorld.sub(vec3(GLASS.x, GLASS.y, GLASS.z))
      const n: any = normalWorld
      const z = p.z.max(0.004)
      const at = clamp(p.xy.div(vec2(HX * 2, -HY * 2)).div(z.mul(2).add(1)).add(0.5), 0.02, 0.98)
      const near = picture.sample(at).level(5.5).rgb.mul(clamp(n.z.negate().mul(0.8).add(0.3), 0, 1)).div(z.mul(z).mul(24).add(1))
      const v: any = p.sub(vec3(cameraPosition.x.sub(GLASS.x), cameraPosition.y.sub(GLASS.y), cameraPosition.z.sub(GLASS.z))).normalize()
      const edge = clamp(dot(n, v).abs().oneMinus(), 0, 1).pow(2.2).mul(smoothstep(0.13, 0.05, p.z))
      const rim = vec3(1, 0.5, 0.2).mul(smoothstep(-0.2, 0.9, dot(n, vec3(0.86, 0.36, 0.1)))).mul(0.16).add(vec3(0.2, 0.3, 0.42).mul(n.y.mul(0.5).add(0.5)).mul(0.1)).mul(edge)
      const street = vec3(1, 0.42, 0.12).mul(clamp(dot(n, vec3(0.86, 0.36, 0.36)), 0, 1)).mul(smoothstep(0.42, 0.2, p.y.sub(p.z.mul(0.42)).abs())).mul(0.12)
      return vec4(vec3(r, g, b).mul(near.mul(1.4).add(street).add(rim).add(mix(vec3(0.011, 0.012, 0.013), vec3(0.02, 0.024, 0.03), float(0.5).add(n.y.mul(0.5))).mul(smoothstep(0.1, 0.015, p.z).mul(1.8).add(1)))), 1)
    })()
    return m
  }
  const skin = new THREE.SkinnedMesh(hand.mesh.geometry, paint(0.5, 0.31, 0.22))
  skin.bind(hand.mesh.skeleton, hand.mesh.bindMatrix)
  skin.frustumCulled = false
  hand.mesh.parent!.add(skin)
  const cloth = new THREE.Mesh(cuff.geometry, paint(0.36, 0.42, 0.5))
  cuff.add(cloth)
  for (const o of [skin, cloth]) { o.layers.set(layer); o.castShadow = o.receiveShadow = false }
}
