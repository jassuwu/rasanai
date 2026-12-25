import * as THREE from 'three/webgpu'
import { clamp, damp, lerp, smooth } from '@core/feel'
import type { Stage } from '@core/stage'
import { block, Kit } from './kit'
import { setLamp, U } from './mood'
import { P } from './place'
import type { Drops } from './drops'
import { float, mix, mx_noise_float, positionLocal, smoothstep, vec2, vec3 } from './tsl'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/**
 * Now and then somebody drives home. A small round van comes down the lane with its lamps on, finds the junction,
 * and turns away past you. It is mostly there for what its light does to the rain.
 */
export function traffic(st: Stage, spray: Drops, onMove: (at: THREE.Vector3, speed: number) => void) {
  const van = new THREE.Group()
  const paint = new THREE.MeshPhysicalNodeMaterial({ color: '#7f8c80', roughness: 0.2, metalness: 0.1 })
  const dark = new THREE.MeshPhysicalNodeMaterial({ color: '#0b0c0d', roughness: 0.6 })
  const glass = new THREE.MeshPhysicalNodeMaterial({ color: '#05070a', roughness: 0.05, specularIntensity: 1 })
  const chrome = new THREE.MeshPhysicalNodeMaterial({ color: '#8d8d88', roughness: 0.25, metalness: 1 })
  {
    // green below the belt and cream above it, with road dirt thrown up from the sills
    const p = positionLocal, belt = smoothstep(0.985, 0.995, p.y.sub(smoothstep(1.2, 1.7, p.x).mul(0.05)))
    const dirt = smoothstep(0.75, 0.3, p.y.add(mx_noise_float(p.mul(vec3(3, 5, 3))).mul(0.14))).mul(0.55)
    paint.colorNode = mix(mix(vec3(0.045, 0.105, 0.085), vec3(0.6, 0.53, 0.4), belt), vec3(0.03, 0.027, 0.024), dirt)
    paint.roughnessNode = mix(float(0.18), float(0.6), dirt)
    // the lamp in the cab is on: a warm window, somebody's head and shoulder against it
    const side = smoothstep(0.7, 0.72, p.z.abs()), at = vec2(p.x.sub(0.66), p.y.sub(1.33))
    const head = smoothstep(0.075, 0.12, at.sub(vec2(0.03, 0.01)).mul(vec2(1.15, 0.9)).length()), back = smoothstep(-0.03, 0.05, at.y.add(0.12).add(at.x.add(0.05).abs().mul(0.55)))
    glass.emissiveNode = vec3(1, 0.55, 0.22).mul(smoothstep(1.05, 1.6, p.y.add(p.x.mul(0.3)).sub(0.2)).mul(0.3).add(0.06)).mul(mix(float(0.12), head.min(back).mul(0.78).add(0.22), side))
  }
  const kit = new Kit()
  // side profile, nose toward +x, extruded across with soft edges
  const shape = new THREE.Shape()
  shape.moveTo(-1.62, 0.34); shape.lineTo(1.5, 0.34); shape.quadraticCurveTo(1.7, 0.36, 1.7, 0.6); shape.quadraticCurveTo(1.7, 0.92, 1.52, 1.0)
  shape.quadraticCurveTo(1.3, 1.62, 0.98, 1.72); shape.quadraticCurveTo(0.2, 1.82, -1.3, 1.76); shape.quadraticCurveTo(-1.62, 1.72, -1.66, 1.4); shape.lineTo(-1.68, 0.5); shape.quadraticCurveTo(-1.68, 0.35, -1.62, 0.34)
  const body = new THREE.ExtrudeGeometry(shape, { depth: 1.16, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.14, bevelSegments: 6, curveSegments: 14 })
  body.translate(0, 0, -0.58)
  kit.add(paint, body)
  for (const s of [-1, 1]) {
    kit.add(glass, block(0.52, 0.42, 0.02, 0.008), 0.72, 1.34, s * 0.722)
    kit.add(dark, block(0.008, 0.95, 0.008, 0.001), 0.4, 0.95, s * 0.722); kit.add(chrome, block(3.0, 0.016, 0.01, 0.003), -0.12, 0.99, s * 0.725); kit.add(chrome, block(0.13, 0.022, 0.024, 0.008), 0.55, 0.9, s * 0.733); kit.add(dark, block(0.008, 0.95, 0.008, 0.001), 1.06, 0.95, s * 0.722)
    for (const x of [1.02, -1.08]) {
      kit.add(dark, new THREE.TorusGeometry(0.21, 0.075, 12, 28), x, 0.285, s * 0.68)
      kit.add(chrome, new THREE.CylinderGeometry(0.15, 0.15, 0.06, 24).rotateX(Math.PI / 2), x, 0.285, s * 0.715)
      kit.add(dark, new THREE.CylinderGeometry(0.33, 0.33, 0.05, 28).rotateX(Math.PI / 2), x, 0.32, s * 0.7)
    }
    kit.add(dark, block(0.05, 0.14, 0.02, 0.006), 1.12, 1.2, s * 0.84)
  }
  kit.add(glass, new THREE.PlaneGeometry(1.14, 0.52).rotateY(Math.PI / 2).rotateZ(0.64), 1.38, 1.518, 0)
  // the dark of its underside, so that it stands on the road
  kit.add(dark, block(3.1, 0.24, 1.2, 0.03), 0, 0.27, 0)
  kit.add(chrome, block(0.06, 0.09, 1.42, 0.02), 1.74, 0.46, 0); kit.add(chrome, block(0.06, 0.09, 1.42, 0.02), -1.76, 0.48, 0)
  van.add(kit.build())
  const lampM = new THREE.MeshBasicNodeMaterial(); lampM.colorNode = vec3(1, 0.86, 0.6).mul(46)
  const tailM = new THREE.MeshBasicNodeMaterial(); tailM.colorNode = vec3(1, 0.05, 0.02).mul(7)
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14), lampM); l.position.set(1.68, 0.74, s * 0.47); l.scale.x = 0.5; van.add(l)
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.08), tailM); t.position.set(-1.83, 0.74, s * 0.56); van.add(t)
  }
  // waits under the street instead of hidden: what is hidden has its shaders built when it first appears, and that is felt
  van.position.y = -30
  st.scene.add(van)
  const beam = new THREE.SpotLight('#ffe4bd', 0, 24, 0.5, 0.7, 2)
  st.scene.add(beam, beam.target)

  const path = new THREE.CatmullRomCurve3([V(2.6, 0, -46), V(0.0, 0, -34), V(-1.7, 0, -22), V(-1.75, 0, -13), V(-1.6, 0, -8.6), V(-0.4, 0, -5.4), V(2.6, 0, -4.05), V(8, 0, -3.95), V(17, 0, -3.95), V(24, 0, -3.95)], false, 'catmullrom', 0.4)
  const long = path.getLength()
  let at = -1, speed = 0
  const here = V(0, 0, 0), next = V(0, 0, 0), a = V(0, 0, 0), dir = V(0, 0, 1)
  return {
    /** Send one now. */
    go() { if (at < 0) { at = 0; speed = 6 } },
    get at() { return at / long },
    update(dt: number) {
      if (at < 0) {
        onMove(here, 0)
        return
      }
      const u = at / long
      // brakes for the junction, then away
      const want = u < 0.55 ? lerp(7.5, 2.3, smooth(u, 0.35, 0.55)) : lerp(2.3, 7, smooth(u, 0.6, 0.8))
      speed = damp(speed, want, 1.4, dt)
      at += speed * dt
      if (at >= long - 0.5) { at = -1; van.position.y = -30; beam.intensity = 0; setLamp(6, null, 0); setLamp(7, null, 0); onMove(here, 0); return }
      path.getPointAt(clamp(at / long), here); path.getPointAt(clamp((at + 0.7) / long), next)
      dir.copy(next).sub(here).setY(0).normalize()
      van.position.copy(here)
      van.position.y = 0.012 * Math.sin(at * 5.1) * clamp(speed / 6)
      van.rotation.set(0, Math.atan2(-dir.z, dir.x), 0.008 * Math.sin(at * 2.3))
      const on = smooth(u, 0.0, 0.06) * smooth(u, 1, 0.94)
      for (const s of [0, 1]) {
        a.set(1.78, 0.74, s ? 0.47 : -0.47).applyMatrix4(van.matrix.compose(van.position, van.quaternion, van.scale))
        // a headlamp only blinds you from in front
        const eye = P.eye
        const f = Math.max(0, (dir.x * (eye.x - a.x) + dir.z * (eye.z - a.z)) / Math.hypot(eye.x - a.x, eye.z - a.z))
        setLamp(6 + s, a, on * (4 + 46 * Math.pow(f, 5)))
      }
      beam.position.set(here.x + dir.x * 1.85, 0.76, here.z + dir.z * 1.85)
      beam.target.position.set(here.x + dir.x * 9, 0.1, here.z + dir.z * 9)
      beam.intensity = 150 * on
      if ((U.wet.value as number) > 0.4) for (let i = 0; i < speed * 1.4; i++) {
        const w = i % 2 ? 1.02 : -1.08, s = Math.random() < 0.5 ? -0.68 : 0.68
        a.set(w, 0.05, s).applyMatrix4(van.matrix)
        spray.add(a.x, 0.04, a.z, dir.x * speed * 0.35 + (Math.random() - 0.5) * 1.4 - dir.z * s * 1.6, 0.5 + Math.random() * 1.5, dir.z * speed * 0.35 + (Math.random() - 0.5) * 1.4 + dir.x * s * 1.6, 0.001 + Math.random() * 0.002, 0.8)
      }
      onMove(here, speed)
    },
  }
}
export type Traffic = ReturnType<typeof traffic>
