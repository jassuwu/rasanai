// Draws the film: one step finer than it is simulated, clear where it still touches skin and cloudy where air got under it.
import * as THREE from 'three/webgpu'
import {
  atan, attribute, cameraViewMatrix, cos, dot, exp2, float, Fn, log2, mix, normalView, normalViewGeometry, positionLocal, positionPrevious, positionViewDirection, pow, screenSize, screenUV, sin, smoothstep, uniform, varying, vec2, vec3, viewportMipTexture,
} from 'three/tsl'
import { fbm } from './field'
import { NOMINAL, type Film } from './film'
import { relief, tip } from './relief'
import { SUN } from './room'

class FilmLight extends (THREE as any).PhysicalLightingModel {
  pass: any; sheet: any
  constructor(pass: any, sheet: any) { super(); this.pass = pass; this.sheet = sheet }
  direct(input: any, builder: any) {
    // Sun that comes through from behind: a little spread all ways, most of it straight on.
    const { lightDirection, lightColor, reflectedLight } = input
    const face = dot(normalView, lightDirection), through = face.negate().clamp(0, 1)
    const ahead = pow(dot(positionViewDirection, lightDirection).negate().clamp(0, 1), 7)
    reflectedLight.directDiffuse.addAssign(lightColor.mul(this.pass).mul(through.mul(0.28).add(ahead.mul(1.5))).add(lightColor.mul(this.sheet).mul(face.abs().mul(0.7).add(0.3))))
    super.direct(input, builder)
  }
}
class FilmMaterial extends THREE.MeshPhysicalNodeMaterial {
  passNode: any = vec3(0)
  sheetNode: any = vec3(0)
  setupLightingModel() { return new FilmLight(this.passNode, this.sheetNode) as any }
}

/** Where it dried cloudier. */
export const blot = (x: number, z: number) => Math.max(-1, Math.min(1, fbm(x, z, 0.014, 71) * 1.7))
/** `held` is 1 while a film is up against the light. `sail` is how much sun a loose one lets through, `line` how bright it is where it lets go, `pinch` where on the map the fingers have it. */
export const filmLook = { cloud: uniform(1), glow: uniform(1), bend: uniform(1), print: uniform(1), held: uniform(0), sail: uniform(1), line: uniform(1), pinch: uniform(new THREE.Vector2()) }

let shared: THREE.MeshPhysicalNodeMaterial | null = null
/** One for every film there will ever be, so that a new one never waits for a shader. */
function filmMaterial(print: THREE.Texture) {
  if (shared) return shared
  const m = new FilmMaterial({ side: THREE.DoubleSide, roughness: 0.2, metalness: 0, ior: 1.47 }) as any
  const at: any = varying(attribute('map', 'vec2'), 'vFilmMap')
  const s: any = varying(attribute('film', 'vec4'), 'vFilm'), pulled: any = varying(attribute('taut', 'vec3'), 'vTaut'), taut = pulled.x, edgeOn = pulled.y, bears = pulled.z
  const thick = s.x, air = smoothstep(0, 1, s.y), edge = s.z, blotch = s.w
  const r = relief(print, at, float(0.00002), float(0.00022), float(0.00006))
  // Read back through normalView everywhere else: three builds the tipped normal once, in its own pass.
  // Pulled tight it draws into fine folds that run out from the fingers.
  const off: any = at.sub(filmLook.pinch), far: any = off.length().max(0.002), turn: any = atan(off.y, off.x)
  const wave: any = turn.mul(17).add(sin(turn.mul(5).add(1.3)).mul(2.4)).add(far.mul(60))
  const fold: any = taut.mul(air).mul(smoothstep(0.075, 0.006, far)).mul(filmLook.held.oneMinus())
  const across: any = vec2(off.y.negate(), off.x).div(far)
  m.normalNode = tip(normalView, at, r.slope.mul(mix(float(0.3), filmLook.print.mul(1.1), air)).add(across.mul(cos(wave).mul(fold).mul(0.34))))
  const n: any = normalView
  const rim = smoothstep(0.55, 0.98, edge)
  const lines = r.crease.mul(0.55).add(r.line.mul(0.3)).add(r.ridge.mul(0.2))
  const milk = float(0.075).add(air.mul(0.07).mul(filmLook.held.oneMinus())).add(thick.mul(0.065)).add(air.mul(0.12).mul(thick.mul(0.5).add(0.5))).mul(blotch.mul(0.35).add(1)).mul(lines.mul(air).add(1)).mul(filmLook.cloud).add(rim.mul(0.3)).add(filmLook.held.mul(thick.mul(0.11).add(0.11).add(blotch.mul(0.05)).add(lines.mul(0.26)))).clamp(0.02, 0.95)
  m.colorNode = vec3(0.97, 0.955, 0.915)
  m.roughnessNode = mix(float(0.2), float(0.27), air).add(blotch.mul(0.04)).add(r.ridge.mul(0.03))
  m.specularIntensityNode = mix(float(0.9), float(1), air)
  const facing = n.z.abs()
  const shift = n.xy.sub(normalViewGeometry.xy.mul(0.6)).mul(vec2(1, -1)).mul(mix(float(0.0015), float(0.012), air)).mul(filmLook.bend)
  // The smaller copies of the picture are smaller by halves, so how blurred it gets has to go by the size of the picture. One
  // look into a small copy shows its squares; five close together do not. Only the first of them takes the copy.
  const blur: any = milk.mul(mix(float(2), float(7), air)).add(filmLook.held.mul(1.5)).add(log2((screenSize as any).y.div(520)).max(0).mul(air)), spread: any = exp2(blur).mul(0.7).div(screenSize)
  const first: any = viewportMipTexture(screenUV.add(shift), blur)
  const look = (x: number, y: number) => { const t = first.sample(screenUV.add(shift).add(spread.mul(vec2(x, y)))); t.updateBeforeType = THREE.NodeUpdateType.NONE; return t.rgb }
  const behind: any = first.rgb.mul(1.4).add(look(0.38, 0.92)).add(look(-0.92, 0.38)).add(look(-0.38, -0.92)).add(look(0.92, -0.38)).div(5.4)
  // Wet-looking where it touches: no air, no scatter at the skin.
  const tint = mix(mix(vec3(0.9, 0.86, 0.83), vec3(0.985, 0.975, 0.95), air), vec3(0.92, 0.8, 0.6), filmLook.held)
  const grazing = pow(facing.oneMinus(), 4).mul(0.45)
  m.backdropNode = behind.mul(tint)
  m.backdropAlphaNode = milk.add(grazing).oneMinus().clamp(0, 1)
  const lens = r.ridge.mul(0.35).add(r.crease.mul(-0.55)).add(r.line.mul(-0.3)).add(1).sub(filmLook.held.mul(r.crease.mul(0.5).add(r.line.mul(0.45)))).max(0.12)
  m.passNode = vec3(1, 0.93, 0.8).mul(milk.mul(0.42).add(0.03)).mul(lens).mul(mix(float(0.25), float(1.9), air)).mul(filmLook.glow).mul(filmLook.held.mul(-0.74).add(1))
  // Off the skin and with the sun behind it, it is the brightest thing there is. What the hand shades still glows a little.
  const loose = air.mul(filmLook.held.oneMinus()).mul(filmLook.sail)
  const cast = r.ridge.mul(0.55).add(r.crease.mul(-0.95)).add(r.line.mul(-0.7)).add(sin(wave).mul(fold).mul(0.25)).add(1).max(0.04)
  const sheer = vec3(1, 0.88, 0.7).mul(cast).mul(thick.mul(0.3).add(0.7)).mul(blotch.mul(0.18).add(1)).add(vec3(rim.mul(0.8))).mul(loose)
  const shown = milk.add(grazing).max(0.08)
  // So thin that it lights up from either side, and more the tighter it is pulled.
  const toSun: any = (cameraViewMatrix as any).transformDirection(vec3(SUN.x, SUN.y, SUN.z)), flat: any = dot(normalViewGeometry, toSun).abs()
  const sunny = flat.add(dot(n, toSun).abs().sub(flat).mul(2.6)).clamp(0, 1.4)
  m.sheetNode = sheer.mul(taut.mul(0.92).add(0.08)).div(shown).mul(0.18)
  // Where it lets go it is stretched white.
  const verge = edgeOn.mul(edgeOn.oneMinus()).mul(4).clamp(0, 1)
  const lets = pow(verge, 22).add(pow(verge, 4).mul(0.16)).mul(bears.mul(1.1).add(0.07)).mul(filmLook.line).mul(filmLook.held.oneMinus())
  // Held right in front of the sun, the sun itself burns through, whatever leaf has its shadow there.
  const burn = pow(dot(positionViewDirection, toSun).negate().clamp(0, 1), 420).mul(filmLook.held).mul(lens).mul(2.4)
  m.emissiveNode = vec3(1, 0.82, 0.56).mul(burn).add(sheer.mul(vec3(1, 0.8, 0.52)).mul(taut.mul(0.96).add(0.04)).mul(sunny.mul(1.15).add(0.06)).mul(0.4).add(vec3(1, 0.88, 0.7).mul(lets).mul(1.6)))
  return (shared = m as THREE.MeshPhysicalNodeMaterial)
}

// Things you can see through are missing from the depth and the motion the lens and the upscaler go by, so a film would
// be blurred like whatever is behind it. This stands in for the loose one there, and leaves the picture itself alone.
const solid = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }) as any
solid.positionNode = Fn((_: any, builder: any) => {
  if (builder.needsPreviousData?.()) (positionPrevious as any).assign(attribute('was', 'vec3'))
  return positionLocal
})()
const standIn = (renderer: any) => { solid.colorWrite = solid.depthWrite = renderer.getMRT() !== null }

export type FilmMesh = ReturnType<typeof filmMesh>
export function filmMesh(film: Film, print: THREE.Texture) {
  const V = film.x.length / 3, E = film.e0.length, N = V + E
  const P = new Float32Array(N * 3), Q = new Float32Array(N * 3), M = new Float32Array(N * 2), S = new Float32Array(N * 4), L = new Float32Array(N * 3), W = new Float32Array(N * 3)
  const pos = new THREE.BufferAttribute(P, 3), nor = new THREE.BufferAttribute(Q, 3), map = new THREE.BufferAttribute(M, 2), state = new THREE.BufferAttribute(S, 4), taut = new THREE.BufferAttribute(L, 3), was = new THREE.BufferAttribute(W, 3)
  for (const a of [pos, nor, state, taut, was]) a.setUsage(THREE.DynamicDrawUsage)
  const group = new THREE.Group()
  const make = (held: boolean) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setAttribute('map', map); g.setAttribute('film', state); g.setAttribute('taut', taut)
    const index = new THREE.BufferAttribute(new Uint16Array(film.faces * 12), 1)
    index.setUsage(THREE.DynamicDrawUsage)
    g.setIndex(index)
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10)
    const mesh = new THREE.Mesh(g, filmMaterial(print))
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.renderOrder = held ? 20 : 21
    group.add(mesh)
    return { mesh, index }
  }
  const on = make(true), off = make(false)
  const depth = new THREE.Mesh(off.mesh.geometry, solid)
  off.mesh.geometry.setAttribute('was', was)
  depth.frustumCulled = false; depth.onBeforeRender = standIn
  group.add(depth)
  let topo = -1, bonds = -1
  /** 0 on the skin and 1 off it, evened out over the neighbours: the line between runs smooth, where the triangles' own goes in teeth. */
  const off1 = new Float32Array(V), sum = new Float32Array(V), many = new Uint8Array(V), bears = new Float32Array(V)
  function even() {
    const n = film.n, e = film.edges
    for (let v = 0; v < n; v++) off1[v] = film.bonded[v] ? 0 : 1
    many.fill(1)
    for (let k = 0; k < e; k++) { many[film.e0[k]]++; many[film.e1[k]]++ }
    for (let pass = 0; pass < 2; pass++) {
      for (let v = 0; v < n; v++) sum[v] = off1[v]
      for (let k = 0; k < e; k++) { const a = film.e0[k], b = film.e1[k]; sum[a] += off1[b]; sum[b] += off1[a] }
      for (let v = 0; v < n; v++) off1[v] = sum[v] / many[v]
    }
  }

  function update() {
    const { x, nor: fn, uv, thick, free, bonded, rim, load, piece, grip } = film
    const n = film.n, e = film.edges, fresh = film.topo !== topo
    if (!fresh) W.set(P)
    let count = 0
    for (let v = 0; v < n; v++) count += bonded[v]
    if (fresh || count !== bonds) even()
    // What a bond bears shows on both sides of the line.
    for (let v = 0; v < n; v++) bears[v] = bonded[v] ? load[v] : 0
    if (grip.on) for (let pass = 0; pass < 2; pass++) for (let k = 0; k < e; k++) {
      const a = film.e0[k], b = film.e1[k]
      if (bears[a] < bears[b] * 0.85) bears[a] = bears[b] * 0.85; else if (bears[b] < bears[a] * 0.85) bears[b] = bears[a] * 0.85
    }
    const mine = grip.on ? piece[grip.v] : -1, tight = Math.min(1, grip.strain * 3)
    for (let v = 0; v < n; v++) {
      // Where the palm turns away its facets stand prouder of the film's own, so it is laid on a little thicker.
      const i = v * 3, up = 0.00016 + thick[v] * 0.5 + (bonded[v] ? Math.max(0, 0.86 - fn[i + 1]) * 0.0005 : 0)
      const lift = bonded[v] ? up : up * Math.max(0, 1 - free[v] * 8)
      P[i] = x[i] + fn[i] * lift; P[i + 1] = x[i + 1] + fn[i + 1] * lift; P[i + 2] = x[i + 2] + fn[i + 2] * lift
      Q[i] = fn[i]; Q[i + 1] = fn[i + 1]; Q[i + 2] = fn[i + 2]
      const s = v * 4
      S[s] = thick[v] / NOMINAL; S[s + 1] = bonded[v] ? 0 : Math.min(1, free[v] * 7); S[s + 2] = rim[v]
      const to = !bonded[v] && piece[v] === mine ? tight : 0, bear = Math.min(1, bears[v]), l = v * 3
      L[l] += (to - L[l]) * (to > L[l] ? 0.4 : 0.12)
      L[l + 1] += (off1[v] - L[l + 1]) * 0.35
      L[l + 2] += (bear - L[l + 2]) * (bear > L[l + 2] ? 0.4 : 0.1)
      if (fresh) { M[v * 2] = uv[v * 2]; M[v * 2 + 1] = uv[v * 2 + 1]; S[s + 3] = blot(uv[v * 2], uv[v * 2 + 1]) }
    }
    for (let k = 0; k < e; k++) {
      const a = film.e0[k] * 3, b = film.e1[k] * 3, o = (V + k) * 3
      const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2]
      // Curved between vertices, by what the normals say.
      const wa = (dx * Q[a] + dy * Q[a + 1] + dz * Q[a + 2]) * 0.125, wb = -(dx * Q[b] + dy * Q[b + 1] + dz * Q[b + 2]) * 0.125
      P[o] = (P[a] + P[b]) * 0.5 - Q[a] * wa - Q[b] * wb
      P[o + 1] = (P[a + 1] + P[b + 1]) * 0.5 - Q[a + 1] * wa - Q[b + 1] * wb
      P[o + 2] = (P[a + 2] + P[b + 2]) * 0.5 - Q[a + 2] * wa - Q[b + 2] * wb
      const nx = Q[a] + Q[b], ny = Q[a + 1] + Q[b + 1], nz = Q[a + 2] + Q[b + 2], sq = nx * nx + ny * ny + nz * nz, l = 1 / Math.sqrt(sq)
      // Folded flat, the two sides cancel out: keep one of them.
      if (sq > 0.02) { Q[o] = nx * l; Q[o + 1] = ny * l; Q[o + 2] = nz * l } else { Q[o] = Q[a]; Q[o + 1] = Q[a + 1]; Q[o + 2] = Q[a + 2] }
      const s = (V + k) * 4, p = film.e0[k] * 4, q = film.e1[k] * 4
      S[s] = (S[p] + S[q]) * 0.5; S[s + 1] = (S[p + 1] + S[q + 1]) * 0.5
      S[s + 2] = film.f1[k] < 0 ? 1 : 0; 
      for (let m = 0; m < 3; m++) L[(V + k) * 3 + m] = (L[film.e0[k] * 3 + m] + L[film.e1[k] * 3 + m]) * 0.5
      S[s + 3] = (S[p + 3] + S[q + 3]) * 0.5
      if (fresh) { const c = film.e0[k] * 2, d = film.e1[k] * 2, m = (V + k) * 2; M[m] = (uv[c] + uv[d]) * 0.5; M[m + 1] = (uv[c + 1] + uv[d + 1]) * 0.5 }
    }
    pos.needsUpdate = nor.needsUpdate = state.needsUpdate = taut.needsUpdate = true
    if (fresh) { map.needsUpdate = true; W.set(P) }
    was.needsUpdate = true
    if (fresh || count !== bonds) {
      bonds = count; topo = film.topo
      const A = on.index.array as Uint16Array, B = off.index.array as Uint16Array
      let a = 0, b = 0
      for (let f = 0; f < film.faces; f++) {
        const i = f * 3, p = film.tri[i], q = film.tri[i + 1], r = film.tri[i + 2]
        const pq = V + film.fe[i], qr = V + film.fe[i + 1], rp = V + film.fe[i + 2]
        const stuck = bonded[p] && bonded[q] && bonded[r]
        const I = stuck ? A : B
        let o = stuck ? a : b
        I[o++] = p; I[o++] = pq; I[o++] = rp; I[o++] = pq; I[o++] = q; I[o++] = qr; I[o++] = rp; I[o++] = qr; I[o++] = r; I[o++] = pq; I[o++] = qr; I[o++] = rp
        if (stuck) a = o; else b = o
      }
      on.mesh.geometry.setDrawRange(0, a); off.mesh.geometry.setDrawRange(0, b)
      on.mesh.visible = a > 0; off.mesh.visible = depth.visible = b > 0
      on.index.needsUpdate = off.index.needsUpdate = true
    }
  }
  update()
  return { group, update, /** It has stopped for good. */ rest() { W.set(P); was.needsUpdate = true }, on: on.mesh, off: off.mesh, dispose() { group.removeFromParent(); on.mesh.geometry.dispose(); off.mesh.geometry.dispose() } }
}
