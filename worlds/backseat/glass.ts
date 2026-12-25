import * as THREE from 'three/webgpu'
import { abs, cos, dot, float, floor, Fn, fract, length, max, min, mix, cameraPosition, exp, normalize, positionLocal, positionWorld, sin, smoothstep, step, uniform, uniformTexture, uv, vec2, vec3 } from 'three/tsl'
import { cloth } from './cloth.ts'
import { finger as fingers } from './finger.ts'
import { sky } from './light.ts'
import { noise, noise2, noiseFlat } from './noise.ts'
import { air } from './road.ts'
import { shining } from './stuff.ts'

type N = any
export const rain = {
  amount: uniform(0), time: uniform(0), speed: uniform(0),
  /** How misted the inside is, 0..1. */
  mist: uniform(0),
  /** How misted yours is at the least, whatever the weather: a hand on the glass means a mouth close to it. */
  breath: uniform(0),
  lampA: uniform(new THREE.Vector3()), colorA: uniform(new THREE.Color()), lampB: uniform(new THREE.Vector3()), colorB: uniform(new THREE.Color()),
  wiper: uniform(0),
}
const h2 = (p: N): N => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453))
const h22 = (p: N): N => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453))

/** Beads that sit, grow and go. p in metres. xy of the result is the slope of the water, z its cover. */
const beads = (p: N, cell: number, dense: N, seed: number): N => {
  const q: N = p.div(cell).add(seed), id: N = floor(q), f: N = fract(q).sub(0.5)
  const r: N = h22(id.add(seed)), r2: N = h2(id.mul(1.7).add(seed))
  const life: N = fract((rain.time as N).mul(r.x.mul(0.05).add(0.035)).add(r2))
  const size: N = r.y.mul(r.y).mul(0.24).add(0.09).mul(smoothstep(0, 0.12, life)).mul(smoothstep(1, 0.93, life))
  const c: N = f.sub(r.sub(0.5).mul(0.5))
  // Not one of them is round.
  const wob: N = sin(c.x.mul(11).add(r2.mul(20))).mul(0.022).add(cos(c.y.mul(9).add(r.x.mul(30))).mul(0.022))
  const d: N = length(c.mul(vec2(1, r2.mul(0.25).add(0.8)))).add(wob)
  const on: N = step(r2, dense)
  const k: N = d.div(size.max(0.001))
  const m: N = smoothstep(1, 0.86, k).mul(on)
  return vec3(c.div(size.max(0.001)).mul(m), m)
}
/** Beads that have grown too heavy. They run along `v`, stop, think, run again, and leave crumbs. */
const runners = (p: N, w: number, l: number, speed: number, dense: N, seed: number): N => {
  const col: N = floor(p.x.div(w)), r: N = h2(vec2(col, seed))
  const t: N = (rain.time as N).mul(speed / l).mul(r.mul(0.7).add(0.65))
  const y: N = p.y.div(l).add(t).add(r.mul(17)), row: N = floor(y), fy: N = fract(y)
  const q: N = h22(vec2(col.add(seed * 3), row))
  // Stick, slip
  const stick: N = sin(t.mul(6.283).add(q.x.mul(6))).mul(0.12).add(0.5)
  const wander: N = sin(p.y.mul(90).add(q.y.mul(40))).mul(0.12).add(sin(p.y.mul(37).add(r.mul(9))).mul(0.17))
  const x: N = fract(p.x.div(w)).sub(0.5).sub(wander).sub(q.x.sub(0.5).mul(0.25))
  const on: N = step(q.y, dense)
  const dx: N = x.mul(w), dy: N = fy.sub(stick).mul(l)
  const R: N = q.x.mul(0.0014).add(0.0022)
  const c: N = vec2(dx, dy.mul(mix(float(0.72), float(1), step(dy, 0))))
  const k: N = length(c).div(R)
  const head: N = smoothstep(1, 0.85, k).mul(on)
  // Crumbs on the way it came
  const cy: N = floor(p.y.div(0.0042)), cr: N = h22(vec2(cy, col.add(seed)))
  const cc: N = vec2(dx.sub(cr.x.sub(0.5).mul(0.0016)), fract(p.y.div(0.0042)).sub(0.5).mul(0.0042))
  const cR: N = cr.y.mul(0.0008).add(0.0005).mul(smoothstep(0.42, 0.03, fy.sub(stick)))
  const crumb: N = smoothstep(1, 0.8, length(cc).div(cR.max(0.00005))).mul(on).mul(step(0, dy.sub(R))).mul(step(fy.sub(stick), 0.42))
  const m: N = max(head, crumb)
  return vec3((mix as any)(cc.div(cR.max(0.00005)), c.div(R), head).mul(m), m)
}

/** All the water on a pane, for its look and for the shade it throws. */
function water(p: N, side: N): N {
  const a: N = rain.amount
  const fast: N = smoothstep(7, 18, rain.speed)
  let w: N = beads(p, 0.0062, a.mul(0.5), 1.3)
  const w2: N = beads(p, 0.0125, a.mul(0.55), 7.1)
  w = mix(w, w2, w2.z)
  const down: N = runners(p, 0.021, 0.13, 0.045, a.mul(0.55).mul(fast.mul(0.8).oneMinus()), 3)
  w = mix(w, down, down.z)
  const back: N = runners(vec2(p.y.add(p.x.mul(-0.22)), p.x.negate()), 0.019, 0.17, 0.16, a.mul(0.6).mul(fast).mul(side), 5)
  return mix(w, vec3(back.y.negate(), back.x, back.z), back.z.mul(side))
}

function paneGeometry(corners: number[][], nu = 1, nv = 1) {
  // corners: bottom front, bottom back, top back, top front
  const p: number[] = [], u: number[] = [], ix: number[] = []
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const a = i / nu, b = j / nv
    for (let k = 0; k < 3; k++) p.push((corners[0][k] * (1 - a) + corners[1][k] * a) * (1 - b) + (corners[3][k] * (1 - a) + corners[2][k] * a) * b)
    u.push(a, b)
    if (i < nu && j < nv) { const q = j * (nu + 1) + i; ix.push(q, q + 1, q + nu + 1, q + 1, q + nu + 2, q + nu + 1) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals()
  return g
}

const PIVOTS: [number, number][] = [[0.42, 0.52], [-0.12, 0.5]]
export function windows(scene: THREE.Scene) {
  const X = (y: number) => (0.889 + 0.03 - y * 0.351) / 0.936
  const side = (s: number, z0: number, z1: number, t0: number, t1: number) => paneGeometry([[s * X(0.72), 0.72, z0], [s * X(0.72), 0.72, z1], [s * X(1.1), 1.1, t1], [s * X(1.1), 1.1, t0]])
  const hand = fingers(), finger = hand.picture
  const mine = (k: string, v: any): N => (uniform(v) as N).onObjectUpdate(({ object }: any) => { const x = object.userData.pane[k]; return x.isUniformNode ? x.value : x })
  /** Drops are opaque and cut out, so the focus of the eye can rest on them. One material for five panes; uv is in metres. */
  const drop = (() => {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
    const at: N = uv(), isSide: N = mine('side', 1), town: N = mine('sky', new THREE.Color())
    // One that has run together under a drawn line is a whole mesh by itself, and its uv says how round it is.
    const w: N = Fn(() => (mix as any)(water(at, isSide), vec3(at, smoothstep(1, 0.86, length(at))), mine('bead', 0)))().toVar()
    m.colorNode = Fn(() => {
      const n: N = w.xy
      const k: N = length(n).clamp(0, 1)
      // A drop is a tiny lens: it holds the whole street upside down.
      // Sky at the bottom, road at the top, and something with a window in between.
      const v: N = n.y.negate(), h: N = h2(floor(at.mul(isSide.mul(16).add(30))))
      const see: N = (air.glow as N).mul(smoothstep(-0.5, 0.9, v).mul(0.34).add(0.015)).add(town.mul(smoothstep(0.3, 0.05, abs(v.sub(h.mul(0.4)))).mul(h).mul(0.10)))
      const glint = (lamp: N, c: N): N => {
        const to: N = lamp.sub(positionWorld).normalize()
        const d: N = vec2(mix(to.x, to.z, isSide), to.y)
        return c.mul(smoothstep(0.42, 0.05, length(n.add(d.mul(0.62)))).mul(0.55).add(smoothstep(0.75, 1, k).mul(0.06)))
      }
      const rim: N = smoothstep(0.55, 1, k)
      return see.mul(rim.mul(-0.75).add(1)).mul(0.95).add(glint(rain.lampA, rain.colorA)).add(glint(rain.lampB, rain.colorB)).add(town.mul(k.oneMinus().mul(0.02).add(0.004)))
    })()
    m.opacityNode = w.z
    m.alphaTest = 0.5
    return m
  })()
  const wet = (from: THREE.BufferGeometry, isSide: boolean, light: any) => {
    const g = from.clone(), p = g.attributes.position, u = g.attributes.uv
    for (let i = 0; i < p.count; i++) u.setXY(i, isSide ? p.getZ(i) : p.getX(i), p.getY(i) * (isSide ? 1.07 : 1.9))
    const mesh = new THREE.Mesh(g, drop)
    mesh.userData.pane = { side: isSide ? 1 : 0, sky: light, bead: 0 }
    mesh.renderOrder = 50
    scene.add(mesh)
    return mesh
  }
  const left = side(-1, 0.06, 0.86, 0.06, 0.72), right = side(1, 0.06, 0.86, 0.06, 0.72), rightF = side(1, -0.95, 0.0, -0.4, 0.0), leftF = side(-1, -0.95, 0.0, -0.4, 0.0)
  const front = paneGeometry([[-0.66, 0.77, -1.225], [0.66, 0.77, -1.225], [0.54, 1.125, -0.6], [-0.54, 1.125, -0.6]])
  const drops = [wet(left, true, sky.left), wet(right, true, sky.left), wet(rightF, true, sky.left), wet(leftF, true, sky.left), wet(front, false, sky.front)]

  /** Breath on the inside, thicker low down and in the corners, and always a little grease. It only shows when lit. */
  const breath = (() => {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
    const p: N = positionLocal, u: N = uv(), across: N = vec2(p.x.add(p.z), p.y), light: N = mine('sky', new THREE.Color()).mul(mine('gain', 1))
    const cloud: N = noise(across.mul(9)).mul(0.18)
    const own: N = mine('own', 0)
    // Yours is misted higher up: you have been breathing on it for an hour.
    const low: N = smoothstep(own.mul(0.5).add(0.75), 0.02, u.y.add(cloud)).add(smoothstep(0.24, 0, min(u.x, u.x.oneMinus()).add(cloud.mul(0.4))).mul(0.5)).clamp(0, 1)
    const drawn: N = (uniformTexture(finger) as N).onObjectUpdate(({ object }: any) => object.userData.pane.drawn)
    const mist: N = max(rain.mist as N, (rain.breath as N).mul(own)).mul(low).mul(drawn.sample(u).r).mul(0.8)
    const grease: N = smoothstep(0.1, 0.65, noise2(across.mul(vec2(11, 34))).add(noise2(across.mul(6)).mul(0.7))).mul(0.035)
    // Mist takes hold of a lamp and spreads it. Where a finger went you see the lamp itself.
    const eye: N = normalize(positionWorld.sub(cameraPosition))
    const halo = (lamp: N, c: N): N => { const k: N = dot(eye, normalize(lamp.sub(cameraPosition))).oneMinus(); return c.mul(exp(k.mul(-14)).mul(0.03).add(exp(k.mul(-160)).mul(0.14))) }
    const spread: N = halo(rain.lampA, rain.colorA).add(halo(rain.lampB, rain.colorB)).mul(own)
    m.colorNode = light.mul(0.16).add(vec3(0.0012, 0.0014, 0.0018)).add(spread).mul(mist.mul(1.4).add(grease)).div(mist.add(grease).max(0.001))
    m.opacityNode = mist.add(grease)
    return m
  })()
  const clear = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat)
  clear.minFilter = finger.minFilter; clear.magFilter = finger.magFilter; clear.needsUpdate = true
  const film = (g: THREE.BufferGeometry, light: any, gain: number, drawn: THREE.Texture, own = 0) => {
    const mesh = new THREE.Mesh(g, breath)
    mesh.userData.pane = { sky: light, gain, drawn, own }
    mesh.renderOrder = 60
    scene.add(mesh)
    return mesh
  }
  const films = [film(left, sky.left, 1, finger, 1), film(right, sky.right, 1, clear), film(rightF, sky.right, 1, clear), film(front, sky.front, 0.5, clear)]
  // The drops that run down from a line. They hang on the pane, so they go where the door goes.
  const base = new THREE.Vector3(), along = new THREE.Vector3(), corner = films[0].geometry.attributes.position, V = (i: number) => new THREE.Vector3().fromBufferAttribute(corner as THREE.BufferAttribute, i)
  const [bf, bb, tf, tb] = [V(0), V(1), V(2), V(3)], up = tf.clone().sub(bf).normalize(), inward = bb.clone().sub(bf).cross(up).normalize()
  if (inward.x < 0) inward.negate()
  const running = [0, 1, 2].map(() => {
    const g = new THREE.PlaneGeometry(2, 2), p = g.attributes.position, u = g.attributes.uv
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); u.setXY(i, x, y); const q = new THREE.Vector3(0, 0, 0.0036 * x).addScaledVector(up, 0.0047 * y); p.setXYZ(i, q.x, q.y, q.z) }
    const m = new THREE.Mesh(g, drop)
    m.userData.pane = { side: 1, sky: sky.left, bead: 1 }; m.renderOrder = 61; m.visible = false; m.frustumCulled = false
    films[0].add(m)
    return m
  })
  const run = () => running.forEach((m, i) => {
    const d = hand.drops[i]
    if (!(m.visible = !!d && d.wait <= 0)) return
    const u = d.x / 1024, v = 1 - d.y / 512
    base.lerpVectors(bf, bb, u); along.lerpVectors(tf, tb, u)
    m.position.lerpVectors(base, along, v).addScaledVector(inward, 0.002)
  })
  // Two blades outside the windscreen, and the clean fan they leave.
  const U = new THREE.Vector3(0, 0.355, 0.625).normalize(), out = new THREE.Vector3(0, 0.625, -0.355).normalize()
  const black = new THREE.Vector3(0.004, 0.004, 0.004)
  const blades = PIVOTS.map(([x, len]) => {
    const pivot = new THREE.Group()
    pivot.position.set(x, 0.762, -1.238).addScaledVector(out, 0.02)
    pivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), U, out.clone().negate()))
    const arm = shining(new THREE.CapsuleGeometry(0.007, len * 0.55, 4, 8).translate(0, len * 0.28, -0.008), cloth.shine, () => black), blade = shining(new THREE.CapsuleGeometry(0.006, len * 0.86, 4, 8).translate(0, len * 0.56, 0), cloth.shine, () => black)
    pivot.add(arm, blade); scene.add(pivot)
    return pivot
  })
  const wipe = (k: number) => { for (const b of blades) b.rotation.set(0, 0, 0), b.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), U, out.clone().negate())), b.rotateZ(1.45 - k * 1.75); return k }
  const caster = new THREE.Raycaster(), spot = new THREE.Vector2()
  /** Where on your own window a point of the screen lies, in the pixels a finger draws in. */
  const touch = (at: THREE.Vector2, camera: THREE.Camera, behind: THREE.Object3D[] = []) => {
    caster.setFromCamera(at, camera)
    const hit = caster.intersectObject(films[0], false)[0]
    if (!hit?.uv || (behind.length && (caster.intersectObjects(behind, false)[0]?.distance ?? 1e9) < hit.distance)) return null
    return spot.set(hit.uv.x * 1024, (1 - hit.uv.y) * 512)
  }
  return { drops, films, blades, wipe, hand, touch, run }
}

/** Shade of the wet glass inside the car: a ray from the lamp, where it crosses the pane, how much water is there. */
export function wetShade(lamp: N): N {
  return Fn(() => {
    const p: N = positionWorld
    const d: N = p.sub(lamp)
    const s: N = lamp.x.sign()
    // side glass, as a plane
    const nx: N = s.mul(0.936), ny = 0.351
    const t: N = float(0.919).sub(lamp.x.mul(nx).add(lamp.y.mul(ny))).div(d.x.mul(nx).add(d.y.mul(ny)))
    const hit: N = lamp.add(d.mul(t.clamp(0, 1)))
    const far: N = length(p.sub(hit))
    const q: N = vec2(hit.z, hit.y.mul(1.07))
    // Soft with distance: near the glass you see drops, on the ceiling only a crawling mottle.
    const fine: N = noiseFlat(q.mul(150).add(vec2(0, (rain.time as N).mul(0.5)))).mul(smoothstep(0.7, 0.1, far)).mul(0.5)
    const broad: N = noiseFlat(vec2(q.x.mul(46), q.y.mul(30).add((rain.time as N).mul(0.32)))).mul(0.42)
    return vec3(fine.add(broad).mul(rain.amount).add(1).max(0.15))
  })()
}
