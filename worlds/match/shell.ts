// Four walls, a floor, a ceiling, two doors and a cold fireplace.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import { maps, surface } from '@core/assets'
import { age, HALF, HEIGHT, settle } from './age'
import { at, board, boxUV, join, mesh, moulding, V } from './kit'

// The graph types cannot follow a shader this loose, so they are left out of it.
const { float, mix, positionWorld, smoothstep, texture, uv, vec2, vec3, vec4, normalMap } = TSL as any

const { x: X, z: Z } = HALF
export const DADO = 0.96

const SKIRT: [number, number][] = [[0, 0], [0.022, 0], [0.022, 0.13], [0.018, 0.145], [0.012, 0.152], [0.012, 0.166], [0.006, 0.176], [0, 0.18]]
const RAIL: [number, number][] = [[0, 0], [0.012, 0.004], [0.02, 0.014], [0.034, 0.022], [0.04, 0.034], [0.034, 0.046], [0.018, 0.05], [0.014, 0.062], [0, 0.068]]
const PICTURE: [number, number][] = [[0, 0], [0.014, 0.006], [0.02, 0.018], [0.03, 0.03], [0.026, 0.042], [0.012, 0.046], [0, 0.05]]
const CORNICE: [number, number][] = [[0, -0.13], [0.012, -0.13], [0.018, -0.118], [0.014, -0.105], [0.03, -0.085], [0.058, -0.055], [0.092, -0.04], [0.1, -0.026], [0.118, -0.02], [0.124, -0.008], [0.124, 0], [0, 0]]

export interface Shell { root: THREE.Group; paint: THREE.Material; wood: THREE.Material; plaster: THREE.Material; paper: THREE.Material }

export async function shell(): Promise<Shell> {
  const root = new THREE.Group()
  const [damask, stain, plasterMaps, floorMaps, paint, trim, ceilingMat, brick, soot] = await Promise.all([
    maps('floral_jacquard'), maps('decrepit_wallpaper'), maps('white_plaster_02'), maps('old_wooden_floor_02'),
    surface('distressed_painted_planks', { tint: '#c9c2a8' }), surface('distressed_painted_planks', { tint: '#e6dfc8' }),
    surface('white_plaster_02', { tint: '#d9cfba', normal: 0.8 }), surface('red_brick_03', { tint: '#8c7a6e' }), surface('concrete_floor_02', { tint: '#1a1715' }),
  ])

  // --- wallpaper: a damask printed over years of damp, with the pale places where pictures used to hang
  const paper = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.92, metalness: 0 })
  const wall = uv()
  const pattern: any = smoothstep(0.045, 0.105, (texture(damask.map, wall.div(vec2(0.52, 0.79))) as any).g)
  const blot: any = texture(stain.map, wall.div(2.5))
  const blot2: any = texture(stain.map, wall.div(3.7).add(vec2(0.37, 0.21)))
  const damp = blot2.r.mul(1.5).clamp(0, 1)
  const printed = mix(vec3(0.150, 0.185, 0.128), vec3(0.33, 0.305, 0.195), pattern)
  const grubby = blot.rgb.div(0.16).clamp(0.25, 1.7)
  const tide = smoothstep(0.22, 0.34, blot2.g.add(positionWorld.y.sub(1.9).mul(0.05)))
  paper.colorNode = printed.mul(mix(vec3(1), grubby, 0.62)).mul(damp.mul(0.7).add(0.62)).mul(mix(vec3(1), vec3(0.74, 0.62, 0.46), tide.mul(0.45)))
  paper.normalNode = normalMap(texture(stain.normalMap, wall.div(2.5)), vec2(0.8))
  paper.roughnessNode = float(0.95).sub(pattern.mul(0.22))
  const paperColor = paper.colorNode
  age(paper, { dust: 0, color: vec4(paperColor as any, 1), roughness: paper.roughnessNode })

  // plain plane walls carrying metres in their uv
  const wallPiece = (w: number, h: number) => {
    const g = new THREE.PlaneGeometry(w, h)
    const a = g.attributes.uv
    for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * w, a.getY(i) * h)
    return g
  }
  const upper = HEIGHT - DADO
  const sides: { w: number; p: THREE.Vector3; r: number }[] = [
    { w: X * 2, p: V(0, 0, -Z), r: 0 },
    { w: X * 2, p: V(0, 0, Z), r: Math.PI },
    { w: Z * 2, p: V(-X, 0, 0), r: Math.PI / 2 },
    { w: Z * 2, p: V(X, 0, 0), r: -Math.PI / 2 },
  ]
  sides.forEach((s, i) => {
    const g = new THREE.Group()
    g.position.copy(s.p)
    g.rotation.y = s.r
    const hung = mesh(wallPiece(s.w, upper), paper, false)
    const uvs = hung.geometry.attributes.uv
    for (let k = 0; k < uvs.count; k++) uvs.setX(k, uvs.getX(k) + i * 1.37)
    hung.position.y = DADO + upper / 2
    const panel = mesh(boxUV(at(board(s.w, DADO, 0.012, 0.001), 0, DADO / 2, 0.006), 1.6, false, i * 0.31), paint, false)
    const skirt = mesh(boxUV(moulding(s.w, SKIRT).translate(0, 0, 0.012), 1.6, true, i * 0.2), trim)
    const rail = mesh(boxUV(moulding(s.w, RAIL).translate(0, DADO - 0.02, 0.006), 1.6, true, 0.3 + i * 0.2), trim)
    const picture = mesh(boxUV(moulding(s.w, PICTURE).translate(0, 2.22, 0), 1.6, true, 0.6 + i * 0.2), trim)
    const cornice = mesh(boxUV(moulding(s.w, CORNICE).translate(0, HEIGHT, 0), 1, true, i * 0.13), ceilingMat)
    g.add(hung, panel, skirt, rail, picture, cornice)
    root.add(g)
  })

  // --- floor: boards running away from you, with the varnish gone where people walked
  const boards = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 })
  const fl = vec2(positionWorld.z.div(2.03), positionWorld.x.div(2.03))
  const plank: any = texture(floorMaps.map, fl)
  const floorTone: any = texture(plasterMaps.map, positionWorld.xz.div(3.1))
  boards.normalNode = normalMap(texture(floorMaps.normalMap, fl).mul(vec4(1, 1, 1, 1)), vec2(1))
  age(boards, { floor: true, color: vec4(plank.rgb.mul(1.35).mul(floorTone.r.mul(1.4).add(0.45)), 1), roughness: (texture(floorMaps.roughnessMap, fl) as any).g.mul(0.9).add(0.08), dust: 0.8 })
  const floor = mesh(new THREE.PlaneGeometry(X * 2, Z * 2).rotateX(-Math.PI / 2), boards, false)
  root.add(floor)

  const flake = await maps('white_rough_plaster')
  const over = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 })
  const cu = positionWorld.xz.div(1.9)
  const old: any = texture(flake.map, positionWorld.xz.div(1.25))
  const sound: any = texture(plasterMaps.map, cu)
  const patch: any = smoothstep(0.30, 0.44, (texture(stain.map, positionWorld.xz.div(6.3).add(0.13)) as any).g.add((texture(plasterMaps.map, positionWorld.xz.div(7.7).add(0.4)) as any).r.mul(0.55)))
  over.normalNode = normalMap(mix(texture(plasterMaps.normalMap, cu), texture(flake.normalMap, positionWorld.xz.div(1.25)), patch), vec2(0.8))
  const ring = smoothstep(0.26, 0.31, (texture(stain.map, positionWorld.xz.div(4.1)) as any).g)
  age(over, { dust: 0, color: vec4(mix(sound.rgb.mul(vec3(1.35, 1.27, 1.1)), old.rgb.mul(vec3(0.8, 0.74, 0.64)), patch).mul(mix(vec3(1), vec3(0.72, 0.56, 0.38), ring.mul(0.5))), 1), roughness: float(0.95) })
  const top = mesh(new THREE.PlaneGeometry(X * 2, Z * 2).rotateX(Math.PI / 2), over, false)
  top.position.y = HEIGHT
  root.add(top)

  // --- chimney breast, boarded fireplace, mantel
  const hearth = new THREE.Group()
  hearth.position.set(0.15, 0, -Z)
  const depth = 0.34
  const bw = 1.62
  const face = wallPiece(bw, HEIGHT - DADO)
  const front = mesh(face, paper, false)
  front.position.set(0, DADO + (HEIGHT - DADO) / 2, depth)
  for (const s of [-1, 1]) {
    const cheek = mesh(wallPiece(depth, HEIGHT), paper, true)
    cheek.position.set((s * bw) / 2, HEIGHT / 2, depth / 2)
    cheek.rotation.y = (s * Math.PI) / 2
    hearth.add(cheek)
  }
  hearth.add(front)
  const plain = await surface('dark_wood', { tint: '#b9a894', roughness: 0.75 })
  const mantel = join(
    at(board(1.62, 0.05, 0.27, 0.008), 0, 1.235, depth + 0.125), at(board(1.54, 0.03, 0.235, 0.012), 0, 1.195, depth + 0.11),
    at(board(1.48, 0.17, 0.09, 0.006), 0, 1.095, depth + 0.045), at(board(0.5, 0.11, 0.02, 0.008), 0, 1.095, depth + 0.095),
    ...[-1, 1].flatMap((s) => [
      at(board(0.17, 1.01, 0.1, 0.006), s * 0.655, 0.505, depth + 0.05), at(board(0.1, 0.72, 0.02, 0.008), s * 0.655, 0.56, depth + 0.102),
      at(board(0.2, 0.15, 0.125, 0.008), s * 0.655, 0.075, depth + 0.0625), at(board(0.2, 0.05, 0.12, 0.01), s * 0.655, 1.0, depth + 0.06),
      at(board(0.1, 0.1, 0.11, 0.03), s * 0.655, 1.14, depth + 0.11),
    ]),
    at(board(0.05, 0.99, 0.05, 0.01), -0.545, 0.495, depth + 0.02), at(board(0.05, 0.99, 0.05, 0.01), 0.545, 0.495, depth + 0.02), at(board(1.14, 0.05, 0.05, 0.01), 0, 0.985, depth + 0.02),
  )
  hearth.add(mesh(boxUV(mantel, [0.9, 0.9], true), plain))
  // tiled slips either side and a black mouth behind
  const mouth = mesh(boxUV(new THREE.BoxGeometry(0.72, 0.74, 0.38), 0.5), soot, false)
  ;(mouth.material as THREE.Material).side = THREE.BackSide
  mouth.position.set(0, 0.37, depth - 0.12)
  const slips = mesh(boxUV(join(at(board(0.17, 0.98, 0.02, 0.002), -0.44, 0.49, depth + 0.008), at(board(0.17, 0.98, 0.02, 0.002), 0.44, 0.49, depth + 0.008), at(board(1.04, 0.24, 0.02, 0.002), 0, 0.86, depth + 0.008)), 0.9), brick)
  const slab = mesh(boxUV(at(board(1.5, 0.045, 0.42, 0.008), 0, 0.022, depth + 0.21), 0.8), await surface('granite_tile', { tint: '#6f665c' }))
  hearth.add(mouth, slips, slab)
  const cap = mesh(boxUV(moulding(bw, CORNICE).translate(0, HEIGHT, depth), 1, true), ceilingMat)
  const pr = mesh(boxUV(moulding(bw, PICTURE).translate(0, 2.22, depth), 1.6, true), trim)
  hearth.add(cap, pr)
  root.add(hearth)

  settle(root, {})
  return { root, paint, wood: plain, plaster: ceilingMat, paper }
}
