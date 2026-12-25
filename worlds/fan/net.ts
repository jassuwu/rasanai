// The mosquito net, tied back beside your head. Too fine to see as threads: it shows as haze, thicker where you look along it.
import * as THREE from 'three/webgpu'
import { abs, cameraPosition, color, dot, float, normalWorld, normalize, positionWorld, pow, smoothstep, uv } from 'three/tsl'
import { Cloth } from './cloth.ts'
import { mesh } from './make.ts'

export function net(scene: THREE.Scene) {
  const cloth = new Cloth({
    columns: 30, rows: 24, size: [1.5, 1.9], weight: 0.045, drag: 0.5, bend: 0.1, damping: 1.2, substeps: 2, passes: 4,
    place(u, v, out) {
      // Gathered by hand and looped with a string two thirds of the way down.
      const waist = 1 - 0.72 * Math.exp(-(((v - 0.62) / 0.2) ** 2))
      const a = u * Math.PI * 9
      out.set(-0.4 + (u - 0.5) * 0.36 * waist, 2.25 - v * 1.86, 0.5 + (u - 0.5) * 0.2 * waist + Math.sin(a) * 0.03 * (0.35 + 0.65 * waist))
    },
    pinned: (c, r) => r === 0 || (r === 15 && c % 3 === 0),
  })
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, roughness: 1 })
  // Both sides look the same through haze, so one drawing of it will do.
  m.forceSinglePass = true
  const view: any = normalize(cameraPosition.sub(positionWorld))
  const along = abs(dot(normalWorld, view)).max(0.1)
  const hem = smoothstep(0.012, 0.006, uv().x.min(uv().x.oneMinus()))
  m.colorNode = color('#e9e4d4')
  m.opacityNode = float(1).sub(pow(float(0.885), float(1).div(along))).add(hem.mul(0.5)).min(0.95)
  const o = mesh(cloth.geometry, m, false, true)
  o.frustumCulled = false
  o.renderOrder = 8
  scene.add(o)
  return cloth
}
