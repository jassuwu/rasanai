import * as THREE from 'three/webgpu'
import { dot, float, Fn, normalView, normalWorld, positionViewDirection, texture, vec3, vec4 } from 'three/tsl'
import type { Stage } from '@core/stage'
import { mirrored } from './light'
import { CABINET } from './place'
import type { Baked } from './scan'

export interface Room {
  /** The street lamp outside, through the gap in the curtains. */
  street: THREE.SpotLight
  /** What little the night itself gives. */
  fill: THREE.HemisphereLight
  clock: THREE.Vector3
}

export function room({ scene }: Stage, b: Baked, picture: any): Room {
  const add = (name: string, m: THREE.Material, cast: boolean) => {
    const o = new THREE.Mesh(b.lumps[name], m)
    o.name = name
    o.castShadow = cast
    o.receiveShadow = true
    scene.add(o)
    return o
  }
  add('props', b.scan.props, true)
  add('teak', b.scan.teak, true)
  add('wall', b.scan.wall, false)
  add('floor', b.scan.floor, false)
  add('lid', b.scan.props, false)

  // the clock's glass, the picture's, and somebody's spectacles: all they do is hold a little of the screen
  const pane = new THREE.NodeMaterial()
  pane.transparent = true
  pane.depthWrite = false
  pane.blending = THREE.AdditiveBlending
  pane.fragmentNode = Fn(() => {
    const f = float(1).sub(dot(normalView, positionViewDirection).clamp()).pow(5).mul(0.95).add(0.05)
    return vec4(mirrored(picture, normalWorld, float(0.12)).mul(f).add(vec3(0.0012, 0.0014, 0.0018)), 1)
  })()
  const panes = add('panes', pane, false)
  panes.receiveShadow = false
  panes.renderOrder = 2

  const street = new THREE.SpotLight('#ffab5e', 60, 0, 0.26, 0.2, 2)
  street.name = 'street'
  street.position.set(5.0, 3.05, 2.55)
  street.target.position.set(0.05, 0.86, 0.02)
  street.castShadow = true
  street.shadow.mapSize.set(2048, 2048)
  street.shadow.bias = -0.0005
  street.shadow.radius = 4
  street.shadow.camera.near = 3.1
  street.shadow.camera.far = 9
  // It comes past a glazing bar and through the net, so on the wall it is a window with flowers in it.
  const slide = b.slide
  ;(street as any).colorNode = Fn(([c]: any) => vec3((texture(slide, c.xy) as any).level(0).r))
  scene.add(street, street.target)

  const fill = new THREE.HemisphereLight('#8fa6cc', '#5a4c3c', 0)
  scene.add(fill)
  return { street, fill, clock: new THREE.Vector3(-0.545, CABINET + 0.09, -0.12) }
}
