// Sooner or later a candle has a moth. It goes round, sits on the rim of the plate, and throws a shadow the size of a bat.
import * as THREE from 'three/webgpu'
import { mix, positionLocal, smoothstep, uniform, vec3 } from 'three/tsl'
import { clamp, damp, drift } from '@core/feel'

const RIM = new THREE.Vector3(-0.058, 0.0175, 0.044)

export function moth() {
  const root = new THREE.Group(), body = new THREE.Group()
  root.add(body)
  const uGlow = uniform(0)
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  const out: any = positionLocal.x.abs().mul(1 / 0.0115)
  const bands: any = smoothstep(0.35, 0.42, out).mul(smoothstep(0.6, 0.52, out)).add(smoothstep(0.86, 0.95, out))
  m.colorNode = mix(vec3(0.8, 0.4, 0.17), vec3(0.24, 0.1, 0.035), bands.mul(0.8)).mul(uGlow) as any
  const wing = new THREE.Shape()
  wing.moveTo(0, -0.0022)
  wing.bezierCurveTo(0.004, -0.0062, 0.0098, -0.0072, 0.0115, -0.0052)
  wing.bezierCurveTo(0.0112, -0.002, 0.0088, 0.0006, 0.0072, 0.0012)
  wing.bezierCurveTo(0.0078, 0.0042, 0.0048, 0.0068, 0.002, 0.0056)
  wing.lineTo(0, 0.002)
  const flat = new THREE.ShapeGeometry(wing, 8)
  flat.rotateX(Math.PI / 2)
  const a = new THREE.Mesh(flat, m), other = flat.clone()
  other.scale(-1, 1, 1)
  const b = new THREE.Mesh(other, m)
  const trunk = new THREE.SphereGeometry(1, 10, 8)
  trunk.scale(0.0013, 0.0012, 0.0052)
  body.add(a, b, new THREE.Mesh(trunk, m))
  // what the flame sees: one soft shape, because wings that beat this fast are a blur and a strobing wall is unkind
  const shade = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicNodeMaterial())
  shade.scale.set(0.0085, 0.0035, 0.0055)
  shade.castShadow = true
  shade.layers.set(2)
  body.add(shade)

  const off = new THREE.Vector3(0.5, 0.5, -0.7), to = new THREE.Vector3(), rim = new THREE.Vector3(), was = new THREE.Vector3(), seat = new THREE.Vector3()
  let here = 0, wait = 0, turn = 0, spell = 6, sitting = false, flap = 0, face = 0
  return {
    root,
    /** `lit` how well the candle burns, `air` how hard the wind blows at it, `shy` something large is close to it. */
    step(dt: number, time: number, lit: number, heart: THREE.Vector3, plate: THREE.Object3D, air: number, shy: number, first: boolean) {
      const calm = lit > 0.7 && air < 0.75 && shy < 0.2
      wait = lit > 0.7 ? wait + dt : 0
      const want = calm && wait > 11
      if (want && here <= 0) { off.set(0.45, 0.4, -0.55); sitting = false; spell = 5 }
      here = want ? Math.min(1, here + dt / 1.2) : Math.max(0, here - dt / 0.7)
      root.visible = here > 0 || first
      if (!root.visible) return
      spell -= dt
      if (spell < 0) { sitting = !sitting; spell = sitting ? 4.5 + 2 * drift(time, 5) : 6 + 3 * drift(time, 6) }
      rim.copy(RIM); plate.localToWorld(rim)
      turn += dt * (4.6 + 2.6 * drift(time * 1.3, 31))
      const far = 0.062 + 0.034 * drift(time * 0.9, 32) + (1 - here) * 0.6
      to.set(Math.cos(turn) * far, 0.012 + 0.036 * drift(time * 1.7, 33) + (1 - here) * 0.4, Math.sin(turn) * far)
      const down = sitting && want
      if (down) to.copy(rim).sub(heart)
      was.copy(off)
      const k = 1 - Math.exp(-dt * (down ? 5 : 7))
      off.lerp(to, k)
      root.position.copy(heart).add(off)
      const landed = down && off.distanceTo(to) < 0.006
      flap = landed ? damp(flap, 1.05 + 0.25 * Math.sin(time * 1.4), 6, dt) : 0.25 + 0.95 * Math.sin(time * 70)
      a.rotation.z = flap; b.rotation.z = -flap
      seat.copy(off).sub(was)
      if (!landed && seat.lengthSq() > 1e-10) { const w = Math.atan2(-seat.x, -seat.z); face += Math.atan2(Math.sin(w - face), Math.cos(w - face)) * (1 - Math.exp(-dt * 14)) }
      body.rotation.set(landed ? 0 : 0.3 * drift(time * 3, 8), face, landed ? 0 : 0.5 * drift(time * 2.2, 9))
      const d2 = off.lengthSq()
      uGlow.value = lit * clamp(0.00042 / (d2 + 0.0035), 0, 0.05)
      shade.visible = here > 0.5 || first
    },
  }
}
