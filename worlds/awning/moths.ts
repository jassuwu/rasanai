import * as THREE from 'three/webgpu'
import type { Stage } from '@core/stage'
import type { Film } from './film'
import { U } from './mood'
import { lamps } from './place'
import { behindStreet, clipOf, premultiplied } from './rain'
import { cameraPosition, cameraProjectionMatrix, float, Fn, hash, instanceIndex, max, positionGeometry, sin, smoothstep, varying, vec3, vec4, viewportSize } from './tsl'

/** Moths at the lamp on the corner. The first drops send them home. */
export function moths(st: Stage, film: Film) {
  const COUNT = 11
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, -1, 0.75, 0, -0.8, -0.5, 0, 1, 0.75, 0, 0.8, -0.5, 0]), 3))
  g.setIndex([0, 1, 2, 0, 4, 3])
  g.instanceCount = COUNT
  const t = st.uTime, i = instanceIndex
  const r = (k: number): any => hash(i.mul(9).add(k))
  const turn = (a: number, b: number, k: number): any => sin(t.mul(r(k).mul(b).add(a)).add(r(k + 1).mul(6.3)))
  const wide = r(0).mul(0.5).add(0.14), l = lamps[0].at
  // two circles that do not agree, and a shake on top
  const c = vec3(turn(1.3, 2.2, 1).mul(wide).add(turn(7, 5, 3).mul(0.05)).add(l.x), turn(1.1, 1.9, 5).mul(wide).mul(0.7).add(turn(9, 4, 2).mul(0.045)).add(l.y - 0.05), turn(1.5, 2, 7).mul(wide).add(l.z + 0.12))
  const dist = c.sub(cameraPosition).length()
  const pixel = dist.mul(2).div(cameraProjectionMatrix.element(1).y).div(viewportSize.y)
  const size = max(r(4).mul(0.007).add(0.011), pixel.mul(1.1)).mul(smoothstep(0.02, 0, U.rain))
  const beat = sin(t.mul(r(6).mul(20).add(60)).add(i)).mul(0.35).add(0.65)
  const m = premultiplied(new THREE.NodeMaterial())
  m.vertexNode = clipOf(c.add(vec3(positionGeometry.x.mul(beat).mul(size), positionGeometry.y.mul(size), 0)))
  const far = varying(dist), near = varying(float(0.09).div(c.sub(vec3(l.x, l.y, l.z)).lengthSq().add(0.05)))
  m.fragmentNode = Fn(() => {
    const a = behindStreet(film, far)
    return vec4(vec3(1, 0.72, 0.42).mul(near).mul(1.5).mul(a), a.mul(0.85))
  })()
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  film.far.add(mesh)
}
