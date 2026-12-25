import * as THREE from 'three/webgpu'
import { cubeTexture, If, output } from 'three/tsl'
import { random } from '@core/feel'
import { reducedMotion } from '@core/stage'
import { LAMPS, OUT } from './beyond'
import { atan, cameraPosition, dot, exp, float, Fn, grain, min, max, mix, positionWorld, select, smoothstep, uniform, vec2, vec3, vec4, type N } from './mats'
import { DOOR } from './plan'

/** The plane of the door: on this side of it the air is clear. */
const SILL = OUT.z1 + 0.06

/** A lamp you can see the light of: where it hangs, where it points, and half its angle. */
interface Beam { at: THREE.Vector3; to: THREE.Vector3; swing: [x: number, z: number, speed: number]; half: number; power: number; dir: THREE.Vector3; tint: N }

/**
 * How much of a narrow beam lies between the eye and what it looks at. The light in a beam thins with the square of the
 * distance, and that sum along a straight line has an answer, so there is nothing to step through and nothing to blur.
 */
const shaft: any = (Fn as any)(([o, r, a, b, lampAt, along, c2]: N[]) => {
  const w: N = o.sub(lampAt).toVar(), rd: N = dot(r, along).toVar(), wd: N = dot(w, along).toVar(), rw: N = dot(r, w).toVar(), ww: N = dot(w, w).toVar()
  const A0: N = rd.mul(rd).sub(c2).toVar(), A: N = select(A0.abs().lessThan(1e-4), float(1e-4), A0).toVar(), B: N = rd.mul(wd).sub(c2.mul(rw)).toVar(), C: N = wd.mul(wd).sub(c2.mul(ww))
  const disc: N = B.mul(B).sub(A.mul(C)).toVar(), q: N = disc.max(0).sqrt().toVar()
  const t1: N = B.negate().sub(q).div(A).toVar(), t2: N = B.negate().add(q).div(A).toVar(), lo: N = min(t1, t2).toVar(), hi: N = max(t1, t2).toVar()
  // across the beam there is a way in and a way out; looking along it there is only one of the two
  const across: N = A.lessThan(0).toVar(), front: N = rd.greaterThan(0).toVar()
  const s: N = max(a, select(across, lo, select(front, hi, float(-99)))).toVar(), e: N = min(b, select(across, hi, select(front, float(99), lo))).toVar()
  const real: N = select(across, disc.greaterThan(0).and(wd.add(rd.mul(lo.add(hi)).mul(0.5)).greaterThan(0)), e.greaterThan(s))
  const h: N = ww.sub(rw.mul(rw)).max(0.0016).sqrt().toVar()
  return select(real.and(e.greaterThan(s)), atan(e.add(rw).div(h)).sub(atan(s.add(rw).div(h))).div(h), float(0))
}).setLayout({ name: 'shaft', type: 'float', inputs: [{ name: 'o', type: 'vec3' }, { name: 'r', type: 'vec3' }, { name: 'a', type: 'float' }, { name: 'b', type: 'float' }, { name: 'lampAt', type: 'vec3' }, { name: 'along', type: 'vec3' }, { name: 'c2', type: 'float' }] })

/** What a mirror ball throws: rows of soft squares, as many to a row as there are mirrors in it. */
function facets(size = 256) {
  const r = random('mirror ball'), faces: CanvasRenderingContext2D[] = []
  for (let f = 0; f < 6; f++) { const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = size; g.fillStyle = '#000'; g.fillRect(0, 0, size, size); g.filter = `blur(${(size * 0.0035).toFixed(2)}px)`; g.fillStyle = '#fff'; faces.push(g) }
  for (let row = 1; row < 19; row++) {
    const high = (row / 19) * Math.PI, n = Math.round(Math.sin(high) * 38), off = r()
    for (let i = 0; i < n; i++) {
      if (r() < 0.2) continue
      const turn = ((i + off + (r() - 0.5) * 0.3) / n) * Math.PI * 2, h = high + (r() - 0.5) * 0.05, d = [Math.sin(h) * Math.cos(turn), Math.cos(h), Math.sin(h) * Math.sin(turn)]
      const k = [0, 1, 2].reduce((a, b) => (Math.abs(d[b]) > Math.abs(d[a]) ? b : a)), [p, q] = [[2, 1], [0, 2], [0, 1]][k], s = d[p] / Math.abs(d[k]), t = d[q] / Math.abs(d[k])
      // one that falls across an edge of the cube would be cut
      if (Math.max(Math.abs(s), Math.abs(t)) > 0.94) continue
      const g = faces[k * 2 + (d[k] > 0 ? 0 : 1)], R = 0.024 * (1 + s * s + t * t) * (0.8 + r() * 0.4) * size
      g.save(); g.translate((s * 0.5 + 0.5) * size, (t * 0.5 + 0.5) * size); g.rotate(k === 1 ? turn : (r() - 0.5) * 0.4)
      // the ceiling is so near that it would get the best of it
      g.globalAlpha = (0.4 + r() * 0.6) * (d[1] > 0.3 ? 0.45 : 1); g.beginPath(); g.roundRect(-R * 0.5, -R * 0.62, R, R * 1.24, R * 0.28); g.fill(); g.restore()
    }
  }
  const t = new THREE.CubeTexture(faces.map((g) => g.canvas)); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true
  return t
}

/** The light of the bathroom, cut out by the frame of its door. `leak` is what your walls give back to the dark side, enough to see a cup by. `x0`..`x1` is how much of the opening it comes through. */
export function slash(at: [number, number, number], leak = 0) {
  const light = new THREE.PointLight('#ffffff', 1, 14, 2); light.position.set(...at); light.updateMatrixWorld()
  const from: N = uniform(light.position), gap = uniform(new THREE.Vector4(DOOR.x0, DOOR.x1, 0, 0.02)), glow = uniform(new THREE.Color(0))
  const k: N = from.z.sub(SILL).div(from.z.sub(positionWorld.z).max(0.05)), p: N = mix(from.xy, positionWorld.xy, k), x: N = p.x.add(p.y.sub(1.5).mul((gap as N).z)), s: N = (gap as N).w
  const through: N = smoothstep((gap as N).x.sub(s), (gap as N).x.add(s), x).mul(smoothstep((gap as N).y.add(s), (gap as N).y.sub(s), x)).mul(smoothstep(DOOR.h, DOOR.h - 0.05, p.y))
  ;(light as any).colorNode = (glow as N).mul(leak ? mix(leak, 1, through) : through)
  return {
    light, gap: gap.value as THREE.Vector4, glow: glow.value as THREE.Color,
    /** Lets the edge of the door run down through `head`: lit on one side of it, dark on the other. `open` 0..1 swings the door away, until all of the face is lit. */
    edge(head: THREE.Vector3, side: number, open = 0) { const L = light.position, t = (L.z - SILL) / Math.max(0.05, L.z - head.z), x = L.x + (head.x - side * (0.012 + 0.34 * open) - L.x) * t + (L.y + (head.y - L.y) * t - 1.5) * gap.value.z; if (side > 0) { gap.value.x = x; gap.value.y = 9 } else { gap.value.x = -9; gap.value.y = x } },
  }
}

/** Everything in that room that hangs from the ceiling and shines. */
export function rig(u: { a: any; b: any; level: any; thick: any }, ball: THREE.Object3D) {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), beam = (o: Omit<Beam, 'dir'>): Beam => ({ ...o, dir: new THREE.Vector3(0, -1, 0) })
  const beams = [
    beam({ at: LAMPS.a, to: V(-1.0, 0, -3.9), swing: [0.5, 0.35, 0.23], half: 0.105, power: 3.8, tint: u.a }),
    beam({ at: LAMPS.b, to: V(2.1, 0, -4.5), swing: [0.55, 0.3, 0.19], half: 0.11, power: 7, tint: u.b }),
    beam({ at: LAMPS.pin, to: ball.position.clone(), swing: [0, 0, 0], half: 0.052, power: 1.5, tint: vec3(1, 0.8, 0.62) }),
  ]
  const spin = uniform(new THREE.Vector2(1, 0)), dots = uniform(new THREE.Color(0))
  const thrown = new THREE.PointLight('#ffffff', 1, 9, 2); thrown.position.copy(ball.position)
  const v: N = positionWorld.sub(vec3(ball.position.x, ball.position.y, ball.position.z)), q: N = vec3(v.x.mul((spin as N).x).sub(v.z.mul((spin as N).y)), v.y, v.x.mul((spin as N).y).add(v.z.mul((spin as N).x)))
  ;(thrown as any).colorNode = (dots as N).mul((cubeTexture as any)(facets(), q).r)

  // Mostly the air is clear. It is only where a beam goes through it that you see there is smoke.
  const smoke = uniform(0), dirs = beams.map((b) => uniform(b.dir))
  const veil: N = (Fn as any)(() => {
    const c: N = (output as N).toVar()
    If(positionWorld.z.lessThan(SILL), () => {
      const way: N = positionWorld.sub(cameraPosition).toVar(), far: N = way.length().toVar(), r: N = way.div(far).toVar()
      const near: N = cameraPosition.z.sub(SILL).max(0).div(r.z.negate().max(0.02)).toVar()
      const d: N = far.sub(near).sub(0.9).max(0), through: N = exp(d.mul(u.thick).negate()).toVar(), side: N = smoothstep(-2.4, 3.0, positionWorld.x)
      const s: N = mix(u.b, u.a, side).mul(mix(0.12, 0.3, smoothstep(0.1, 2.5, positionWorld.y))).add(vec3(1, 0.42, 0.14).mul(smoothstep(2.6, 0.2, positionWorld.sub(vec3(-2.0, 1.2, -7)).length())).mul(0.3)).mul(through.oneMinus()).toVar()
      const curl: N = mix(0.55, 1.35, grain(vec2(positionWorld.x.mul(0.6).add(r.y).add(smoke), positionWorld.y.sub(r.x.mul(0.7))), 2.6).level(2).r)
      beams.forEach((b, i) => s.addAssign(b.tint.mul(shaft(cameraPosition, r, near, far, vec3(b.at.x, b.at.y, b.at.z), dirs[i], float(Math.cos(b.half) ** 2))).mul(b.power * 0.1).mul(curl)))
      c.assign(vec4(c.rgb.mul(through).add(s.mul(u.level)), c.a))
    })
    return c
  })()

  const aim = new THREE.Vector3(), warm = new THREE.Color('#ffd2a0')
  return {
    beams, thrown, veil,
    step(party: number, bright: number) {
      const turn = party * (reducedMotion ? 0.05 : 0.17), sway = reducedMotion ? 0.15 : 1
      spin.value.set(Math.cos(turn), Math.sin(turn)); ball.rotation.y = -turn; smoke.value = party * 0.018
      for (const b of beams) { const [x, z, w] = b.swing; aim.copy(b.to); aim.x += x * sway * Math.sin(party * w); aim.z += z * sway * Math.sin(party * w * 1.7 + 1); b.dir.copy(aim).sub(b.at).normalize() }
      ;(dots.value as THREE.Color).copy(warm).lerp(u.a.value, 0.3).multiplyScalar(15 * bright)
    },
  }
}
export type Rig = ReturnType<typeof rig>
