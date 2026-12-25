// The kadai and the oil inside it.
import * as THREE from 'three/webgpu'
import {
  cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, color, dot, exp, float, Fn, length, max, min, mix,   normalize, positionLocal, positionView, positionWorld, pow, reflect, refract, screenUV, step, transformNormalToView, varying, vec2, vec3, vec4,
  viewportDepthTexture, viewportSharedTexture, perspectiveDepthToViewZ, normalLocal, normalWorld, select,
} from 'three/tsl'
import { bowl, bowlSlope, DEPTH, R, SUN, TALL, WALL } from './dims'
import { fuse, rod, sheet, turned } from './geo'
import { LEVEL_SCALE } from './oil'
import { bowlAt, burnerLight, fbm2, fresnel, noise2, oilyShadow, roomAlong, stains, sunThrough, thickness, toPan, u, waves, smoothstep, bump, perlin, worley } from './optics'

/** Handle comes toward the player's left hand. */
export const HANDLE = (TALL ? new THREE.Vector3(-0.32, 0.13, 0.94) : new THREE.Vector3(-0.66, 0.13, 0.74)).normalize()
export const GRIP = 0.205

function iron() {
  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, roughness: 0.5 })
  const p = positionLocal
  const r = length(p.xz)
  const inner = smoothstep(-0.0012, -0.0004, p.y.sub(bowlAt(r))).mul(step(r, R + 0.0005))
  // Beaten by hand: shallow overlapping dents, then years of carbon on top.
  const dents = worley(p.mul(118))
  const grit = perlin(p.mul(950)).mul(0.5).add(perlin(p.mul(310)))
  const crust = smoothstep(-0.1, 0.5, perlin(p.mul(62)).add(perlin(p.mul(170)).mul(0.5))).mul(float(1).sub(inner))
  const height = dents.mul(0.00026).add(grit.mul(mix(0.00001, 0.00005, crust))).add(crust.mul(0.00028))
  m.normalNode = bump(height.mul(0.45))
  const rim = smoothstep(DEPTH - 0.0035, DEPTH - 0.0002, p.y).mul(smoothstep(R - 0.003, R - 0.001, r))
  const worn = smoothstep(0.1, 0.55, perlin(p.mul(90)).add(0.25)).mul(rim)
  const seasoned = mix(vec3(0.011, 0.0088, 0.0076), vec3(0.024, 0.0165, 0.0118), smoothstep(-0.4, 0.5, perlin(p.mul(38))))
  const varnish = smoothstep(0.022, 0.05, p.y).mul(inner).mul(smoothstep(-0.2, 0.6, perlin(vec3(p.x.mul(60), p.y.mul(18), p.z.mul(60)))))
  const base = mix(mix(seasoned, vec3(0.034, 0.0165, 0.0075), varnish.mul(0.7)), vec3(0.011, 0.0105, 0.0102), crust)
  // Where the spoon has scraped for years the iron shows through, grey and streaked.
  const turn = perlin(vec3(r.mul(900), p.x.mul(24), p.z.mul(24))).mul(0.15).add(perlin(vec3(p.x.mul(1300).add(p.z.mul(420)), p.z.mul(90), 3)).mul(0.25))
  const scraped = smoothstep(0.062, 0.03, r.add(perlin(p.mul(70)).mul(0.014))).mul(inner)
  const bare = mix(vec3(0.07, 0.064, 0.056), vec3(0.205, 0.19, 0.168), smoothstep(-0.35, 0.5, turn.add(dents.mul(0.5)).sub(0.2)))
  m.colorNode = mix(mix(base, bare.mul(0.4), scraped.mul(0.85)), vec3(0.19, 0.175, 0.16), worn)
  m.metalnessNode = worn.mul(0.85)
  const oily = inner.mul(float(1).sub(varnish.mul(0.35)))
  m.roughnessNode = mix(mix(float(0.52), float(0.83), crust), float(0.4), oily).add(grit.mul(0.05)).sub(worn.mul(0.08)).clamp(0.2, 1)
  m.clearcoatNode = oily.mul(0.28)
  m.clearcoatRoughnessNode = float(0.24)
  m.emissiveNode = burnerLight(normalWorld).mul(vec3(0.35, 0.33, 0.3)).mul(float(1).sub(inner)).mul(float(1).sub(rim))
  m.receivedShadowNode = oilyShadow
  return m
}

export function kadai() {
  const group = new THREE.Group()
  const mat = iron()
  const pts: THREE.Vector2[] = []
  const steps = 30
  for (let i = 0; i <= steps; i++) { const r = R * Math.pow(i / steps, 0.8); pts.push(new THREE.Vector2(r, bowl(r))) }
  for (let i = 1; i <= 7; i++) { const a = Math.PI - (i / 7) * Math.PI; pts.push(new THREE.Vector2(R + WALL / 2 + (Math.cos(a) * WALL) / 2, DEPTH + Math.sin(a) * WALL * 0.45)) }
  for (let i = steps; i >= 0; i--) {
    const r = R * Math.pow(i / steps, 0.8), s = bowlSlope(r), c = 1 / Math.sqrt(1 + s * s)
    pts.push(new THREE.Vector2(Math.max(0, r + WALL * s * c), bowl(r) - WALL * c))
  }
  const bowlMesh = new THREE.Mesh(new THREE.LatheGeometry(pts.reverse(), 128), mat)
  // Nothing beaten by hand is a perfect circle.
  const pos = bowlMesh.geometry.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i), a = Math.atan2(z, x), k = 1 + Math.max(0, (y - 0.03) / DEPTH) * (0.006 * Math.sin(a * 2 + 1) + 0.0035 * Math.sin(a * 5))
    pos.setX(i, x * k); pos.setZ(i, z * k)
    if (y > 0.05) pos.setY(i, y + 0.0007 * Math.sin(a * 3 + 2))
  }
  bowlMesh.geometry.computeVertexNormals()
  group.add(bowlMesh)

  // A forged strap, riveted, that narrows into a rod and ends in a turned wooden grip with a hanging loop.
  const side = new THREE.Vector3(HANDLE.z, 0, -HANDLE.x).normalize()
  const up = new THREE.Vector3().crossVectors(side, HANDLE).normalize().multiplyScalar(-1)
  if (up.y < 0) up.negate()
  const start = new THREE.Vector3(HANDLE.x, 0, HANDLE.z).normalize().multiplyScalar(R + WALL * 0.7).setY(DEPTH * 0.72)
  const along = (t: number, out: THREE.Vector3) => out.copy(start).addScaledVector(HANDLE, t).addScaledVector(up, 0.011 * Math.sin(Math.min(1, t / 0.1) * Math.PI * 0.5))
  const strap = sheet(20, 26, (uu, vv, o) => {
    const t = -0.004 + vv * 0.125
    along(t, o)
    const w = 0.0105 * (1 - vv * 0.52), h = 0.0021 + vv * 0.0019
    const a = uu * Math.PI * 2
    const c = Math.cos(a), s = Math.sin(a), k = 1 / Math.pow(Math.abs(c) ** 5 + Math.abs(s) ** 5, 0.2)
    o.addScaledVector(side, c * k * w).addScaledVector(up, s * k * h)
  }, true)
  const handleMat = mat.clone()
  const plate = new THREE.Mesh(strap, handleMat)
  group.add(plate)
  const rivets = new THREE.MeshPhysicalNodeMaterial({ color: '#1d1a18', metalness: 0.55, roughness: 0.46 })
  for (const [a, b] of [[-0.0055, 0.012], [0.0055, 0.012], [0, 0.026]]) {
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.0026, 18, 10).scale(1, 0.34, 1), rivets)
    along(b, rivet.position); rivet.position.addScaledVector(side, a).addScaledVector(up, 0.0024)
    rivet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up)
    group.add(rivet)
  }
  const wood = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.5 })
  {
    const p = positionLocal
    const t = dot(p.sub(vec3(start.x, start.y, start.z)), vec3(HANDLE.x, HANDLE.y, HANDLE.z))
    const across = p.sub(vec3(HANDLE.x, HANDLE.y, HANDLE.z).mul(t))
    const grain = perlin(vec3(across.mul(420).xy, t.mul(38))).add(perlin(vec3(across.mul(1300).xz, t.mul(60))).mul(0.5))
    const burnt = smoothstep(0.155, 0.12, t.add(perlin(p.mul(120)).mul(0.012)))
    m(wood, mix(mix(vec3(0.17, 0.075, 0.03), vec3(0.075, 0.03, 0.013), smoothstep(-0.3, 0.6, grain)), vec3(0.012, 0.009, 0.008), burnt.mul(0.92)))
    wood.roughnessNode = float(0.46).add(grain.mul(0.1)).add(burnt.mul(0.3))
    wood.normalNode = bump(grain.mul(0.00009))
  }
  const grip = sheet(28, 40, (uu, vv, o) => {
    along(0.118 + vv * 0.108, o)
    const e = Math.min(1, Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(vv * 2 - 1), 9))))
    const r = (0.0084 + 0.0024 * Math.sin(vv * Math.PI * 0.9 + 0.35) + 0.0009 * Math.sin(vv * 9)) * e
    const a = uu * Math.PI * 2
    o.addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r * 0.86)
  }, true)
  group.add(new THREE.Mesh(grip, wood))
  const end = along(0.226, new THREE.Vector3())
  const loop: THREE.Vector3[] = []
  for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI * 2 - Math.PI; loop.push(end.clone().addScaledVector(HANDLE, 0.009 + Math.cos(a) * 0.009).addScaledVector(side, Math.sin(a) * 0.0065)) }
  group.add(new THREE.Mesh(rod(loop, 0.0013, 40, 8), mat))
  group.traverse((o) => { o.castShadow = o.receiveShadow = true })
  return { group: fuse(group), along, side, up }
}
const m = (mat: THREE.MeshPhysicalNodeMaterial, node: any) => { mat.colorNode = node }

/** What you see when you look into the oil: the iron bent by the surface, gold taken out of white, the window on top. */
export function oilSurface() {
  const rings = 56, around = 112
  const g = new THREE.CircleGeometry(1, around)
  const pos: number[] = [0, 0, 0], index: number[] = []
  for (let i = 1; i <= rings; i++) for (let j = 0; j < around; j++) { const a = (j / around) * Math.PI * 2, r = (R - 0.0004) * Math.pow(i / rings, 0.85); pos.push(Math.cos(a) * r, 0, Math.sin(a) * r) }
  for (let j = 0; j < around; j++) index.push(0, 1 + ((j + 1) % around), 1 + j)
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < around; j++) {
    const a = 1 + i * around + j, b = 1 + i * around + ((j + 1) % around), c = a + around, d = b + around
    index.push(a, b, c, b, d, c)
  }
  g.deleteAttribute('normal'); g.deleteAttribute('uv')
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)

  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  mat.positionNode = vec3(positionLocal.x, waves(positionLocal.xz).z.div(LEVEL_SCALE), positionLocal.z)
  const shade = Fn(() => {
    const p: any = toPan(positionWorld).toVar()
    const w = waves(p.xz).toVar()
    const st = stains(p.xz).mul(vec4(3, 3, 1.42, 1)).toVar()
    const r = length(p.xz)
    const deep = w.z.div(LEVEL_SCALE).sub(bowlAt(r)).toVar()
    deep.lessThan(0.00002).discard()
    const outward = p.xz.div(max(r, 1e-4))
    // Oil climbs the iron a hair's breadth. That bright line is half of why it reads as liquid.
    const climb = exp(deep.div(-0.00075)).mul(0.75)
    const fizz = st.z.mul(0.16)
    const fine = vec2(perlin(vec3(p.xz.mul(900), u.heat.mul(3))), perlin(vec3(p.zx.mul(900), 5.2))).mul(fizz)
    const slope = w.xy.add(outward.mul(climb)).add(fine)
    const n: any = (normalize(vec3(slope.x.negate(), 1, slope.y.negate())) as any).toVar()
    const v: any = (normalize as any)(u.panInv.mul(positionWorld.sub(cameraPosition))).toVar()
    const into: any = (refract as any)(v, n, 1 / 1.47).toVar()

    // The scene behind, first straight, then along the bent ray to whatever really lies there.
    const zHere = positionView.z
    const zOf = (at: any) => perspectiveDepthToViewZ(viewportDepthTexture(at).r, cameraNear, cameraFar)
    const straight = zHere.sub(zOf(screenUV)).max(0).mul(length(positionView).div(zHere.negate()))
    const down = min(straight.mul(v.y.negate()), deep.mul(1.3))
    const hit = p.add(into.mul(down.div(into.y.negate())))
    const clip = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(u.panRot.mul(hit).add(u.panPos), 1))
    const bent = clip.xy.div(clip.w).mul(vec2(0.5, -0.5)).add(0.5)
    // Something that floats can stand in the way of the bent ray. Look just past it, then just before it.
    const past = mix(screenUV, bent, 1.45), short = mix(screenUV, bent, 0.6)
    const open = (q: any) => step(zOf(q), zHere.add(0.0006))
    const at = mix(mix(mix(screenUV, short, open(short)), past, open(past)), bent, open(bent)).toVar()
    const behind = viewportSharedTexture(at).rgb

    const lit = sunThrough(positionWorld).mul(u.sun).toVar()
    const path = down.div(into.y.negate()).add(down.div(u.sunPan.y.max(0.25)))
    const body = exp(thickness(st).mul(path.max(0.0008)).negate())
    const seen = behind.mul(body).toVar()
    // A little light turns round inside: gold where the oil is deep, spice where there is spice.
    const cloud = st.x.mul(0.5).add(st.y.mul(0.6)).add(u.brown.mul(0.22)).add(0.05)
    const inner = mix(vec3(0.62, 0.4, 0.09), vec3(0.5, 0.06, 0.012), st.y.div(st.x.add(st.y).add(0.08))).mul(mix(vec3(1), vec3(0.3, 0.16, 0.09), u.brown))
    seen.addAssign(inner.mul(cloud).mul(float(1).sub(exp(deep.mul(-190)))).mul(vec3(1, 0.72, 0.45).mul(lit).mul(0.75).add(0.05)))
    // Froth is a raft of tiny bubbles: bright walls, clear middles, never a coat of paint.
    const raft = worley(vec3(p.xz.mul(620), u.heat.mul(2))), walls = smoothstep(0.28, 0.62, raft)
    const froth = smoothstep(0.1, 0.9, st.z).mul(walls.mul(0.85).add(0.15))
    seen.assign(mix(seen, vec3(0.8, 0.52, 0.17).mul(vec3(1, 0.76, 0.48).mul(lit).mul(0.8).add(0.06)), froth.mul(0.34)))

    const nw = u.panRot.mul(n), vw = normalize(positionWorld.sub(cameraPosition))
    const out = reflect(vw, nw)
    const f = fresnel(dot(vw, nw).negate(), float(0.036))
    // The window lies on the oil, a little turned down. Its edge starting to wobble is the shimmer.
    const mirror = roomAlong(positionWorld, out, float(0.0)).mul(0.72).toVar()
    const s = dot(out, vec3(SUN.x, SUN.y, SUN.z))
    const glint = smoothstep(0.9984, 0.9998, s).mul(95).add(pow(max(s, 0), 900).mul(9)).add(pow(max(s, 0), 90).mul(0.5))
    mirror.addAssign(u.sunColor.mul(glint).mul(lit))
    // The blue of the burner only shows where the oil is thin at the side.
    return vec4(mix(seen, mirror, f), smoothstep(0.00002, 0.00032, deep))
  })
  const out = shade()
  mat.colorNode = out.rgb
  mat.opacityNode = out.a
  const mesh = new THREE.Mesh(g, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  return mesh
}
void [color, varying, fbm2, transformNormalToView, normalLocal, select, turned]
