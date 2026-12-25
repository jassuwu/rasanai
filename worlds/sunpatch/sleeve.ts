/**
 * An old blue jumper, one piece from the cuff to the shoulder. The shared sleeve stops short of the elbow, and lying down
 * you see past it, so this one is a single tube bent along the arm: nothing to come apart.
 */
import * as THREE from 'three/webgpu'
import {
  Fn, attribute, cameraPosition, cameraViewMatrix, cos, cross, dot, float, floor, fract, hash, instanceIndex, max, mix, mx_noise_float, normalize, positionPrevious, positionWorld, sin, smoothstep,
  uniform, varying, vec2, vec3, vec4,
} from 'three/tsl'
import type { Hand } from '@core/hand'
import { noise } from './grain.ts'
import { light, through } from './sun.ts'

const FORE = 0.255, BEND = 0.085, UPPER = 0.36
const ROWS = 104, AROUND = 60, LAYERS = 4
const CUFF = 0.062
/** Stitches: how wide, how tall. */
const W = 1 / 58, H = 0.0042

export function jumper(arm: Hand) {
  // The shared sleeve is not drawn, but it knows how thick this wrist is and which bone carries it.
  const shared = arm.root.getObjectByName('sleeve') as THREE.SkinnedMesh
  shared.visible = false
  const near = { x0: 9, x1: -9, y0: 9, y1: -9 }, far = { x: 0, y: 0, z: 0, n: 0 }
  const sp = shared.geometry.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i)
    if (z > 0.03 && z < 0.05) { near.x0 = Math.min(near.x0, x); near.x1 = Math.max(near.x1, x); near.y0 = Math.min(near.y0, y); near.y1 = Math.max(near.y1, y) }
    if (z > 0.19 && z < 0.24) { far.x += x; far.y += y; far.z += z; far.n++ }
  }
  const bone = arm.mesh.skeleton.bones[shared.geometry.attributes.skinIndex.getX(0)]
  const inverse = arm.mesh.skeleton.boneInverses[arm.mesh.skeleton.bones.indexOf(bone)]
  const cuffAt = new THREE.Vector3((near.x0 + near.x1) / 2, (near.y0 + near.y1) / 2, 0.04)
  const along = new THREE.Vector3(far.x / far.n, far.y / far.n, far.z / far.n).sub(cuffAt).normalize()
  cuffAt.addScaledVector(along, (0.012 - 0.04) / along.z)
  const wideX = (near.x1 - near.x0) / 2, wideY = (near.y1 - near.y0) / 2

  const frame = () => ({ from: uniform(new THREE.Vector3(0, -9, 0)), u: uniform(new THREE.Vector3(0, 0, 1)), v: uniform(new THREE.Vector3(0, 0, 1)), xu: uniform(new THREE.Vector3(1, 0, 0)), xv: uniform(new THREE.Vector3(1, 0, 0)), long: uniform(0.3) })
  const now = frame(), was = frame()
  type Frame = ReturnType<typeof frame>
  const shed = uniform(0)

  // --- a strip of numbers: how far up the arm, how far round
  const at: number[] = [], ix: number[] = []
  for (let i = 0; i <= ROWS; i++) for (let j = 0; j <= AROUND; j++) {
    // More rows at the cuff and round the elbow, where the shape turns.
    const k = i / ROWS
    at.push(k < 0.62 ? (k / 0.62) * (FORE + BEND) : FORE + BEND + ((k - 0.62) / 0.38) * (UPPER - BEND), j / AROUND, 0)
  }
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < AROUND; j++) { const a = i * (AROUND + 1) + j, b = a + AROUND + 1; ix.push(a, a + 1, b, a + 1, b + 1, b) }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(ix)
  g.instanceCount = LAYERS

  const place = (f: Frame, m: any, turn: any, out: any) => {
    // Past the elbow the cloth is as long as it needs to be to reach the shoulder.
    const past = max(m.sub(FORE + BEND), 0).mul((f.long as any).sub(BEND).div(UPPER - BEND)).add(FORE + BEND)
    const s: any = m.min(FORE + BEND).add(past.sub(FORE + BEND))
    const k = s.sub(FORE - BEND).div(2 * BEND).clamp(0, 1)
    const elbow = (f.from as any).add((f.u as any).mul(FORE))
    const straight = (f.from as any).add((f.u as any).mul(s.min(FORE - BEND)))
    const corner = (f.u as any).mul(k.mul(2).sub(k.mul(k)).mul(BEND)).add((f.v as any).mul(k.mul(k).mul(BEND)))
    const centre = straight.add(corner).add((f.v as any).mul(max(s.sub(FORE + BEND), 0)))
    const t = normalize((mix as any)(f.u, f.v, k)) as any
    const x0 = (mix as any)(f.xu, f.xv, k)
    const x = normalize(x0.sub(t.mul(dot(x0, t)))) as any, y = cross(t, x) as any
    const a = turn.mul(Math.PI * 2)
    const ring = x.mul(cos(a)).add(y.mul(sin(a)))
    // --- how much room there is in it
    const rib = smoothstep(CUFF + 0.004, CUFF - 0.002, m)
    const blouse = smoothstep(CUFF - 0.002, CUFF + 0.02, m).mul(smoothstep(0.2, 0.08, m)).mul(0.0065)
    const grow = smoothstep(CUFF, 0.24, m)
    const rx = mix(float(wideX), float(0.050), grow).add(smoothstep(0.26, 0.6, m).mul(0.010)).add(blouse)
    const ry = mix(float(wideY), float(0.048), grow).add(smoothstep(0.26, 0.6, m).mul(0.012)).add(blouse)
    let r: any = rx.mul(cos(a)).pow(2).add(ry.mul(sin(a)).pow(2)).sqrt().add(0.0012)
    r = r.sub(smoothstep(0.004, 0, m).mul(0.0016))
    // Wool that has been pushed up a thousand times: soft rolls behind the cuff, creases on the inside of the bend.
    const inner = normalize((f.v as any).sub(f.u as any).add(vec3(0, 1e-3, 0))), bent = (f.v as any).sub(f.u as any).length()
    const pinch = smoothstep(-0.1, 0.9, dot(ring, inner)).mul(bent.min(1.2)).mul(m.sub(FORE).div(0.075).pow(2).negate().exp())
    const slow = mx_noise_float(vec3(cos(a).mul(1.4), sin(a).mul(1.4), m.mul(17))), quick = mx_noise_float(vec3(cos(a).mul(1.9).add(4), sin(a).mul(1.9), m.mul(46)))
    const loose = rib.oneMinus()
    r = r.add(loose.mul(slow.mul(0.0052).add(quick.mul(0.0030).mul(smoothstep(0.24, 0.07, m).add(0.35)))))
    r = r.add(sin(m.mul(215).add(slow.mul(3))).mul(0.0052).sub(0.003).mul(pinch))
    r = r.add(cos(turn.mul(Math.PI * 2 * 29)).mul(0.0009).mul(rib))
    // It hangs from the top of the arm.
    const hang = vec3(0, -1, 0).add(t.mul(t.y)).mul(loose.mul(smoothstep(CUFF, 0.2, m).mul(0.010).add(0.003)))
    return centre.add(ring.mul(r.add(out))).add(hang)
  }

  const p = attribute('position', 'vec3') as any
  const m0 = p.x, turn = p.y
  const layer = float(instanceIndex)
  const lift = layer.mul(0.00105)
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 1, metalness: 0 })
  m.positionNode = Fn(() => {
    // Where it was a frame ago is worked out too, or the picture smears a moving arm along its own edges.
    positionPrevious.assign(place(was, m0, turn, lift))
    return place(now, m0, turn, lift)
  })()
  const e = 0.004
  const here = place(now, m0, turn, float(0))
  const up = place(now, m0.add(e), turn, float(0)).sub(here), round = place(now, m0, turn.add(1 / AROUND), float(0)).sub(here)
  const T = normalize(varying(up)) as any, B = normalize(varying(round)) as any
  const N0 = normalize(cross(B, T)) as any

  // --- the knit: two slanted legs to a stitch, columns pushed together
  const cu = varying(turn) as any, cv = varying(m0) as any, up1 = varying(layer) as any
  const rib = smoothstep(CUFF + 0.001, CUFF - 0.001, cv)
  const height = (c: any) => {
    const x = c.x.div(W), y = c.y.div(H), side = fract(x).sub(0.5), lean = y.add(side.abs().mul(1.6)), leg = side.abs().sub(0.25).div(0.25), row = fract(lean).sub(0.5).div(0.6)
    const stitch = max(float(1).sub(leg.mul(leg).mul(0.95)).sub(row.mul(row).mul(0.75)), 0).sqrt().mul(0.0013)
    const cord = cos(c.x.mul(Math.PI * 2 * 29)).mul(0.5).add(0.5).pow(0.7).mul(0.0016)
    return stitch.mul(mix(1, 0.7, rib)).add(cord.mul(rib))
  }
  const c0 = vec2(cu, cv), h0 = height(c0).toVar()
  const girth = 0.30, dx = 0.0003
  const du = height(c0.add(vec2(dx / girth, 0))).sub(h0).div(dx), dv = height(c0.add(vec2(0, dx))).sub(h0).div(dx)
  const nW = normalize(N0.sub(B.mul(du)).sub(T.mul(dv))) as any
  m.normalNode = normalize((cameraViewMatrix as any).mul(vec4(nW, 0)).xyz)

  const deep = smoothstep(0.0001, 0.0013, h0)
  const cell = floor(cu.div(W)).add(floor(cv.div(H)).mul(61))
  const heather = noise(cu.mul(256), cv.mul(900), 'r').mul(0.5).add(0.5)
  const faded = (varying(mx_noise_float(vec3(cos(turn.mul(6.283)).mul(1.3), sin(turn.mul(6.283)).mul(1.3), m0.mul(9)))) as any).mul(0.5).add(0.5)
  const blue = mix(vec3(0.115, 0.185, 0.265), vec3(0.30, 0.36, 0.40), heather.mul(0.55).add(faded.mul(0.35)))
  let wool: any = blue.mul(hash(cell as any).mul(0.22).add(0.88))
  // The elbow went, and somebody mended it with the only other wool in the house.
  const patch = vec2(cu.sub(0.5).mul(girth), cv.sub(FORE + 0.012))
  const worn = smoothstep(0.034, 0.031, patch.length().add(noise(patch.x.mul(70), patch.y.mul(70), 'b').mul(0.004)))
  const weft = fract(patch.x.div(0.0042)).sub(0.5).abs(), warp = fract(patch.y.div(0.0042)).sub(0.5).abs()
  const darn = mix(vec3(0.42, 0.20, 0.045), vec3(0.52, 0.29, 0.085), smoothstep(0.2, 0.4, weft.sub(warp).abs())).mul(smoothstep(0.5, 0.36, max(weft, warp)).mul(0.5).add(0.5))
  wool = mix(wool, darn, worn)
  wool = wool.mul(mix(0.34, 1.06, mix(deep, float(1), worn.mul(0.7))))
  // What a visit leaves behind.
  let hairs: any = float(0)
  for (const [size, seed] of [[0.026, 1.7], [0.017, 8.3]]) {
    const q = vec2(cu.mul(girth), cv).div(size), id = floor(q), f = fract(q).sub(0.5)
    const a = hash((id.x as any).add(id.y.mul(57)).add(seed)).mul(6.283), gone = hash((id.x as any).mul(13).add(id.y).add(seed * 3))
    const l = vec2(f.x.mul(cos(a)).add(f.y.mul(sin(a))), f.y.mul(cos(a)).sub(f.x.mul(sin(a))))
    const line = l.y.sub(l.x.mul(l.x).mul(gone.sub(0.5))).abs().mul(size)
    hairs = hairs.add(smoothstep(0.00034, 0.00012, line).mul(smoothstep(0.42, 0.36, l.x.abs())).mul(smoothstep(gone, gone.add(0.05), (shed as any).mul(0.62))))
  }
  wool = mix(wool, vec3(0.62, 0.27, 0.075), hairs.min(1).mul(smoothstep(0.5, 0, up1)))
  m.colorNode = wool.mul(up1.mul(0.10).add(1))
  m.aoNode = deep.mul(0.55).add(0.45)

  // Fuzz: thin shells with fewer and fewer hairs. Against the sun they are what makes it wool.
  const nap = noise(cu.mul(448), cv.mul(1100), 'g').mul(0.5).add(0.5)
  m.maskNode = up1.lessThan(0.5).or(nap.greaterThan(up1.mul(0.085).add(0.53)) as any) as any
  const V = cameraPosition.sub(positionWorld).normalize()
  const edge = dot(V, N0).abs().oneMinus()
  const into = dot(V, light.L).negate().max(0)
  const seen = varying(through(here.add(light.L.mul(0.02)), { glass: false })) as any
  m.emissiveNode = light.beam.mul(seen).mul(edge.pow(3).mul(into.pow(3).mul(0.3).add(0.03))).mul(wool.mul(1.15).add(vec3(0.05, 0.036, 0.018))).mul(up1.mul(0.3).add(0.55))

  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true

  const M = new THREE.Matrix4(), a = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), x = new THREE.Vector3(), turnBy = new THREE.Quaternion()
  let first = true
  const copy = (to: Frame, from: Frame) => { to.from.value.copy(from.from.value); to.u.value.copy(from.u.value); to.v.value.copy(from.v.value); to.xu.value.copy(from.xu.value); to.xv.value.copy(from.xv.value); to.long.value = from.long.value }
  return {
    mesh, shed,
    follow(shoulder: THREE.Vector3) {
      copy(was, now)
      M.multiplyMatrices(bone.matrixWorld, inverse)
      a.copy(cuffAt).applyMatrix4(M)
      u.copy(along).transformDirection(M)
      x.set(1, 0, 0).transformDirection(M); x.addScaledVector(u, -x.dot(u)).normalize()
      now.from.value.copy(a); now.u.value.copy(u); now.xu.value.copy(x)
      v.copy(shoulder).sub(a.addScaledVector(u, FORE))
      now.long.value = Math.max(BEND + 0.05, v.length())
      v.normalize()
      now.v.value.copy(v)
      now.xv.value.copy(x.applyQuaternion(turnBy.setFromUnitVectors(u, v)))
      if (first) { first = false; copy(was, now) }
    },
  }
}
