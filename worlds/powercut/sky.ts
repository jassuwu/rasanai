// The real sky over 13 north, half past eight on an April evening, facing a little south of west: every star in
// the Yale catalogue, which is every star a person can see. The city hides nearly all of them until it stops.
import * as THREE from 'three/webgpu'
import {
  Fn, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, dot, exp, float, instancedBufferAttribute, max, mix, mx_fractal_noise_float, mx_noise_float,
  positionLocal, positionWorld, screenSize, sin, smoothstep, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl'
import { power } from './light.ts'
import { file } from '@core/files'

const LAT = 13.08 * Math.PI / 180
const SIDEREAL = 8.9 * Math.PI / 12
const FACING = 256 * Math.PI / 180

/** Equatorial unit vector to world. */
const turn = (() => {
  const cT = Math.cos(SIDEREAL), sT = Math.sin(SIDEREAL), cL = Math.cos(LAT), sL = Math.sin(LAT), cA = Math.cos(FACING), sA = Math.sin(FACING)
  const up = [cL * cT, cL * sT, sL], north = [-sL * cT, -sL * sT, cL], east = [-sT, cT, 0]
  const x = [0, 1, 2].map((i) => -sA * north[i] + cA * east[i])
  const z = [0, 1, 2].map((i) => -(cA * north[i] + sA * east[i]))
  return new THREE.Matrix3().set(x[0], x[1], x[2], up[0], up[1], up[2], z[0], z[1], z[2])
})()
const eq = (ra: number, dec: number) => { const a = ra * Math.PI / 180, d = dec * Math.PI / 180; return new THREE.Vector3(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)).applyMatrix3(turn) }

export async function sky(uTime: any) {
  const group = new THREE.Group()
  const uStars = uniform(1)
  const uAir = uniform(0.04)
  // the faintest magnitude an eye can make out just now
  const uLimit = uniform(2.2)

  // --- the dome: airglow, the haze of the lit city, the river
  const pole = uniform(eq(192.86, 27.13)), heart = uniform(eq(266.4, -28.94))
  const dome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: true })
  dome.colorNode = Fn(() => {
    const d: any = positionWorld.sub(cameraPosition).normalize()
    const h = max(d.y, 0)
    const low = exp(h.mul(-5))
    const air = (power.sky as any).mul(float(0.5).add(low.mul(1.5))).mul(uAir)
    const b = dot(d, pole)
    const along = dot(d, heart).mul(0.5).add(0.5)
    const cloud = mx_fractal_noise_float(d.mul(5.5).add(3.7), 4).mul(0.5).add(0.5)
    const dust = smoothstep(0.35, 0.75, mx_fractal_noise_float(d.mul(9).add(11), 3).mul(0.5).add(0.5))
    // too many and too faint to be points: they are a grain in the light
    const grit = mx_noise_float(d.mul(95)).add(mx_noise_float(d.mul(210).add(9)).mul(0.8)).max(0).mul(1.5).add(0.62)
    const river = exp(b.mul(b).mul(-46)).mul(cloud.mul(cloud).mul(2.1).add(0.12)).mul(grit).mul(float(1).sub(dust.mul(exp(b.mul(b).mul(-300))).mul(0.7))).mul(along.mul(0.6).add(0.62))
    const milk = vec3(0.8, 0.88, 1.0).mul(river).mul(smoothstep(0.02, 0.35, h)).mul(0.00105).mul(uStars).mul(smoothstep(5.2, 6.9, uLimit))
    const haze = (power.street as any).mul(vec3(1, 0.86, 0.74)).mul(float(0.011).add(low.mul(0.05)))
    // under the horizon there is only more city
    return air.add(milk).add(haze).mul(smoothstep(-0.03, 0.005, d.y).mul(0.9).add(0.1))
  })()
  const ball = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 20), dome)
  ball.frustumCulled = false
  ball.renderOrder = -10
  group.add(ball)

  // --- the stars
  const raw = await (await fetch(file('/worlds/powercut/stars.bin'))).arrayBuffer()
  const view = new DataView(raw)
  const all = raw.byteLength / 8
  const dirs: number[] = [], look: number[] = []
  const v = new THREE.Vector3()
  for (let i = 0; i < all; i++) {
    v.set(view.getInt16(i * 8, true), view.getInt16(i * 8 + 2, true), view.getInt16(i * 8 + 4, true)).normalize().applyMatrix3(turn)
    if (v.y < 0.02) continue
    dirs.push(v.x, v.y, v.z)
    look.push(view.getUint8(i * 8 + 6) / 25 - 2, view.getUint8(i * 8 + 7) / 80 - 0.5, (i * 0.618) % 1)
  }
  const n = dirs.length / 3
  const quad = new THREE.PlaneGeometry(2, 2)
  const g = new THREE.InstancedBufferGeometry()
  g.index = quad.index
  g.setAttribute('position', quad.attributes.position)
  g.setAttribute('uv', quad.attributes.uv)
  g.instanceCount = n
  const aDir: any = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(dirs), 3), 'vec3' as any)
  const aLook: any = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(look), 3), 'vec3' as any)
  const m = new THREE.NodeMaterial() as any
  m.transparent = true
  m.depthWrite = false
  m.blending = THREE.AdditiveBlending
  const alt = max(aDir.y, 0.03)
  const mag = aLook.x.add(float(0.2).div(alt).min(4))
  const twinkle = sin((uTime as any).mul(aLook.z.mul(5).add(5)).add(aLook.z.mul(400))).mul(sin((uTime as any).mul(3.1).add(aLook.z.mul(91)))).mul(float(0.09).div(alt.add(0.12))).add(1)
  const flux = float(10).pow(mag.sub(5.2).mul(-0.4)).mul(twinkle)
  const size = float(1.75).add(flux.pow(0.4).mul(0.36)).min(4.6)
  m.vertexNode = Fn(() => {
    const clip: any = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(cameraPosition.add(aDir.mul(300)), 1)).toVar()
    clip.xy.addAssign(positionLocal.xy.mul(size).mul(2).div(screenSize).mul(clip.w))
    return clip
  })()
  const bv = aLook.y
  const tint = mix(mix(vec3(0.66, 0.78, 1), vec3(1, 0.97, 0.92), smoothstep(-0.2, 0.6, bv)), vec3(1, 0.7, 0.42), smoothstep(0.6, 1.7, bv))
  const vFlux = varying(flux.div(size.mul(size)).mul(2.3).mul(smoothstep((uLimit as any).add(0.35), (uLimit as any).sub(0.5), mag))), vTint = varying(tint)
  m.fragmentNode = Fn(() => {
    const r = uv().sub(0.5).mul(2).length()
    const core = exp(r.mul(r).mul(-4.5)).sub(0.011).max(0)
    return vec4(vTint.mul(vFlux).mul(core).mul(uStars).mul(0.0046), 1)
  })()
  const stars = new THREE.Mesh(g, m)
  stars.frustumCulled = false
  stars.renderOrder = -9
  group.add(stars)
  return { group, uStars, uAir, uLimit, count: n, at(p: THREE.Vector3) { ball.position.copy(p) } }
}
void attribute; void vec2
