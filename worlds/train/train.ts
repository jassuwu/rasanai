import * as THREE from 'three/webgpu'
import {
  attribute, cameraPosition, color, dot, float, Fn, fract, instanceIndex, mix, mx_noise_float, normalViewGeometry, normalWorld, positionGeometry, positionLocal, positionWorld,
  pow, reflect, sin, smoothstep, texture, uniform, uv, vec2, vec3,
} from './tsl.ts'
import { random } from '@core/feel'
import type { Stage } from '@core/stage'
import type { Air } from './air.ts'
import { coach, type CoachKind } from './coach.ts'
import { kit } from './kit.ts'
import { loco } from './loco.ts'
import { COACH, coachX, COACHES, LOCO, RAIL_Y, TRACK_Z } from './plan.ts'

type N = any
export interface Car { kind: CoachKind; name: string; seed: number; turned: boolean; livery: number; x: number; full: number }

/** An ordinary long-distance express, front to back. */
export const formation: Car[] = (() => {
  const r = random('rake')
  const names = ['SLR', 'GS', 'GS', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'B1', 'B2', 'B3', 'A1', 'GS', 'GS', 'SLR']
  return names.slice(0, COACHES).map((name, i) => {
    const kind: CoachKind = name === 'SLR' ? 'van' : /^[AB]/.test(name) ? 'cold' : 'sleeper'
    return { kind, name, seed: i % 3, turned: r.chance(0.5), livery: 0, x: coachX(i), full: name === 'GS' ? 1 : kind === 'cold' ? 0.35 : 0.7 }
  })
})()

/** What a smooth thing mirrors: the sky above, the field below. */
export function mirrored(air: Air, n: N, strength: N | number): N {
  const view = positionWorld.sub(cameraPosition).normalize()
  const r = reflect(view, n)
  const f = pow(float(1).sub(dot(view.negate(), n).clamp(0, 1)), 5).mul(0.94).add(0.045)
  const below = (air.earth as N).mul(1.7)
  return mix(below, air.sky(r), smoothstep(-0.06, 0.1, r.y)).mul(f).mul(strength)
}

function lettering() {
  const c = document.createElement('canvas')
  c.width = 2048; c.height = 1024
  const g = c.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height)
  g.textBaseline = 'middle'
  const cell = (i: number, draw: (x: number, y: number) => void) => draw((i % 4) * 512, Math.floor(i / 4) * 128)
  const r = random('numbers')
  // One row of boards per kind of carriage: number, class in three scripts, the letter on the end.
  const kinds = [['SLEEPER CLASS', 'शयनयान', 'படுக்கை வகுப்பு'], ['SECOND CLASS', 'द्वितीय श्रेणी', 'இரண்டாம் வகுப்பு'], ['AC 3 TIER', 'वातानुकूलित', 'குளிர்சாதனம்'], ['LUGGAGE', 'सामान', 'சரக்கு']]
  for (let i = 0; i < 32; i++) cell(i, (x, y) => {
    g.fillStyle = '#fff'
    const [en, hi, ta] = kinds[Math.floor(i / 8)]
    if (i % 2 === 0) { g.font = '700 74px "Helvetica Neue", Arial, sans-serif'; g.fillText(`${r.int(86, 99)}${r.int(100, 999)}`, x + 14, y + 68) }
    else { g.font = '600 38px "Kohinoor Devanagari", "Noto Sans Devanagari", sans-serif'; g.fillText(hi, x + 8, y + 26); g.font = '600 34px "Helvetica Neue", Arial, sans-serif'; g.fillText(en, x + 8, y + 67); g.font = '600 30px "Tamil Sangam MN", "Noto Sans Tamil", sans-serif'; g.fillText(ta, x + 8, y + 106) }
  })
  const t = new THREE.CanvasTexture(c)
  t.anisotropy = 8
  return t
}

export function train(st: Stage, air: Air) {
  const root = new THREE.Group()
  root.position.set(-4000, RAIL_Y, TRACK_Z)
  st.scene.add(root)
  /** 0 by day, 1 when the lamps are what lights the inside. */
  const cabin = uniform(0)
  /** After sunset steel gives its colour up and the windows are what is left of a train. */
  const dusk = uniform(0)
  const noseAt = uniform(0)
  const lampOn = uniform(1)
  const paintAttr: N = (attribute as any)('paint', 'vec4')
  const P: N = positionGeometry
  const dents = (scale: number, amount: number): N => {
    const a = P.mul(vec3(scale * 0.7, scale, scale))
    return (normalViewGeometry as any).add(vec3(mx_noise_float(a), mx_noise_float(a.add(17)), 0).mul(amount)).normalize()
  }
  const words = lettering()
  const car: N = (attribute as any)('car', 'vec4')

  /** Carriages roll and nod on their springs, each one late after the last. */
  const sway = Fn(() => {
    const p: N = positionLocal.toVar()
    const i = float(instanceIndex)
    const t = st.uTime
    const roll = sin(t.mul(5.3).add(i.mul(1.9))).mul(0.0042).add(sin(t.mul(3.1).add(i.mul(0.7))).mul(0.0035))
    const nod = sin(t.mul(9.1).add(i.mul(2.7))).mul(0.006)
    const lift = smoothstep(0.7, 1.1, p.y)
    return vec3(p.x, p.y.add(nod.mul(lift)).sub(p.z.mul(roll).mul(lift)), p.z.add(p.y.mul(roll).mul(lift)))
  })

  /** Light inside a carriage: what falls in at the windows, and the tubes when they are on. */
  const indoors = (albedo: N): N => {
    // One tube in the ceiling of each bay. It shines down, so seats are lit, laps are lit, and under the berths it is dark.
    const inCar = fract(positionWorld.x.sub(noseAt).add(LOCO + 0.5).negate().div(COACH.pitch)).sub(0.5).mul(COACH.pitch)
    const bay = fract(inCar.div(COACH.bay).add(0.5)).sub(0.5).mul(COACH.bay)
    const to = vec3(bay.negate(), float(RAIL_Y + 3.5).sub(positionWorld.y), positionWorld.z.sub(TRACK_Z).negate())
    const d2 = dot(to, to)
    const facing = dot(normalWorld, to.div(d2.sqrt().max(0.05))).mul(0.8).add(0.2).max(0)
    const lit = facing.mul(1.9).div(d2.mul(0.75).add(0.5)).add(0.1)
    return albedo.mul(vec3(1.06, 0.74, 0.38)).mul(cabin).mul(lit)
  }

  // --- carriage paint: railway blue, a pale band along the windows, and a year of the line on top of it
  const paint = new THREE.MeshStandardNodeMaterial()
  {
    const tag = paintAttr.w
    const y = P.y, x = P.x
    const isRoof = smoothstep(0.5, 0.9, tag).mul(smoothstep(1.6, 1.4, tag))
    const n1 = mx_noise_float(P.mul(vec3(0.7, 1.1, 1)).add(car.y.mul(31)))
    const n2 = mx_noise_float(P.mul(vec3(5.5, 1.2, 5)).add(car.y.mul(13)))
    const n3 = mx_noise_float(P.mul(vec3(22, 5, 22)))
    const band = smoothstep(1.9, 1.915, y).mul(smoothstep(2.875, 2.86, y))
    const trim = smoothstep(0.012, 0.006, y.sub(1.9).abs().sub(0.018)).add(smoothstep(0.012, 0.006, y.sub(2.86).abs().sub(0.016))).clamp(0, 1)
    const deep = mix(color('#0f2f63'), color('#173a72'), car.y)
    const pale = mix(color('#4f8fbf'), color('#6aa3c8'), car.y)
    let c: N = mix(mix(deep, pale, band), color('#cfc4a4'), trim)
    c = mix(c, mix(color('#6b6357'), color('#8a8272'), n1.add(0.5)).mul(paintAttr.rgb), isRoof)
    // boards by the doors
    const s = P.z.sign()
    const u1 = x.mul(s).add(7.72).div(1.15), v1 = y.sub(1.42).div(0.29)
    const cellAt = car.z
    const board = (u0: N, v0: N, which: N) => {
      const col = which.mod(4), row = which.div(4).floor()
      const at = vec2(u0.clamp(0.002, 0.998).add(col).div(4), float(1).sub(row.add(float(1).sub(v0.clamp(0.01, 0.99))).div(8)))
      return texture(words, at).r.mul(smoothstep(0, 0.001, u0)).mul(smoothstep(1, 0.999, u0)).mul(smoothstep(0, 0.001, v0)).mul(smoothstep(1, 0.999, v0))
    }
    const u2 = x.mul(s).sub(6.2).div(1.5), v2 = y.sub(1.35).div(0.38)
    const ink = board(u1, v1, cellAt.mul(2)).add(board(u2, v2, cellAt.mul(2).add(1))).mul(smoothstep(1.55, 1.6, P.z.abs()))
    c = mix(c, color('#e3dcc4'), ink.mul(n3.mul(0.3).add(0.8)).clamp(0, 1))
    // dust from below, soot from above, rust weeping from every sill
    const dust = smoothstep(1.95, 0.95, y).mul(0.62).add(smoothstep(0.1, 0.7, n1).mul(0.2)).add(n2.mul(0.12)).clamp(0, 0.85)
    c = mix(c, color('#8a6a45'), dust.mul(isRoof.oneMinus()).mul(0.72))
    const weep = smoothstep(0.18, 0.55, mx_noise_float(vec3(x.mul(9), y.mul(0.5), car.y.mul(9)))).mul(smoothstep(1.25, 1.95, y)).mul(smoothstep(2.05, 1.95, y))
    c = mix(c, color('#5a3218'), weep.mul(0.55))
    c = mix(c, c.mul(0.55), smoothstep(0.1, 0.5, mx_noise_float(vec3(x.mul(6), y.mul(1.2), 3))).mul(smoothstep(2.8, 3.3, y)).mul(0.6))
    // The same sheet of steel from the inside: railway cream, gone the colour of tea.
    const within = smoothstep(COACH.half - 0.03, COACH.half - 0.045, P.z.abs()).mul(smoothstep(COACH.body / 2 - 0.02, COACH.body / 2 - 0.035, x.abs())).mul(isRoof.oneMinus())
    c = mix(c, color('#b3ab8c').mul(n3.mul(0.12).add(0.9)).mul(smoothstep(1.2, 2.2, y).mul(0.35).add(0.65)), within)
    paint.colorNode = c.mul(float(1).sub(dusk.mul(0.935).mul(within.oneMinus())))
    const rough = mix(float(0.34), float(0.85), dust.add(isRoof.mul(0.7)).clamp(0, 1))
    paint.roughnessNode = rough
    paint.metalnessNode = float(0)
    paint.normalNode = dents(1.4, 0.016)
    paint.aoNode = smoothstep(0.7, 1.7, y).mul(0.5).add(0.5).mul(within.mul(-0.55).add(1))
    paint.emissiveNode = mirrored(air, normalWorld, float(0.95).sub(rough.mul(0.9)).mul(within.oneMinus()).mul(float(1).sub(dusk.mul(0.82))).mul(smoothstep(1.5, 1.9, tag).mul(-0.8).add(1))).add(indoors(c).mul(within))
  }

  const metal = new THREE.MeshStandardNodeMaterial()
  {
    const n = mx_noise_float(P.mul(9))
    metal.colorNode = mix(paintAttr.rgb, color('#6e5236'), smoothstep(0.9, 0.3, P.y).mul(0.4).add(n.mul(0.2)).clamp(0, 0.7))
    metal.roughnessNode = float(0.72).add(n.mul(0.15))
    metal.metalnessNode = float(0.1)
    metal.aoNode = smoothstep(0, 1.3, P.y).mul(0.55).add(smoothstep(0.7, 1.45, P.z.abs()).mul(0.35)).add(0.08)
  }
  const bright = new THREE.MeshStandardNodeMaterial({ roughness: 0.3, metalness: 0.4 })
  bright.colorNode = paintAttr.rgb
  bright.emissiveNode = mirrored(air, normalWorld, 1.4)

  const inside = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 })
  {
    const c = paintAttr.rgb.mul(mx_noise_float(P.mul(3)).mul(0.12).add(0.92))
    inside.colorNode = c
    inside.aoNode = smoothstep(0.7, 1.6, P.z.abs()).mul(0.32).add(0.24)
    inside.emissiveNode = indoors(c)
  }
  const glass = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.2, side: THREE.DoubleSide })
  {
    const tint = paintAttr.rgb
    const t = paintAttr.w
    glass.colorNode = tint.mul(0.6)
    glass.opacityNode = t.lessThan(0.5).select(float(0.3), t.lessThan(1.5).select(float(0.82), t.lessThan(2.5).select(float(0.62), float(0.97))))
    glass.emissiveNode = mirrored(air, normalWorld, 1.3).add(tint.mul(vec3(1.1, 0.72, 0.34)).mul(cabin).mul(0.8))
  }
  const lamp = new THREE.MeshBasicNodeMaterial()
  lamp.colorNode = vec3(1, 0.8, 0.5).mul(cabin.mul(5).add(0.55))
  const head = new THREE.MeshBasicNodeMaterial()
  head.colorNode = vec3(1, 0.9, 0.68).mul(26).mul(lampOn)
  const marker = new THREE.MeshBasicNodeMaterial()
  marker.colorNode = vec3(1, 0.75, 0.45).mul(1.6)
  for (const m of [paint, metal, inside, glass, lamp, bright]) m.positionNode = sway()
  const mats: Record<string, THREE.Material> = { paint, metal, inside, glass, lamp, bright, head, marker }

  // --- carriages, one draw per kind and material
  const o = new THREE.Object3D()
  const groups = new Map<string, Car[]>()
  for (const c of formation) { const key = c.kind + (c.kind === 'sleeper' ? c.seed : 0); if (!groups.has(key)) groups.set(key, []); groups.get(key)!.push(c) }
  const r = random('cars')
  for (const [key, cars] of groups) {
    const parts = coach(cars[0].kind, cars[0].kind === 'sleeper' ? cars[0].seed : 0)
    const data = new Float32Array(cars.length * 4)
    cars.forEach((c, i) => data.set([c.livery, r(), (c.kind === 'cold' ? 8 : c.kind === 'van' ? 12 : c.name === 'GS' ? 4 : 0) + (i % 4), c.x], i * 4))
    for (const [name, g] of Object.entries(parts)) {
      g.setAttribute('car', new THREE.InstancedBufferAttribute(data, 4))
      const mesh = new THREE.InstancedMesh(g, mats[name], cars.length)
      cars.forEach((c, i) => { o.position.set(c.x, 0, 0); o.rotation.set(0, c.turned ? Math.PI : 0, 0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix) })
      mesh.frustumCulled = false
      mesh.receiveShadow = true
      mesh.name = key + name
      if (name === 'glass') mesh.renderOrder = 3
      root.add(mesh)
    }
  }

  // --- the engine
  const red = new THREE.MeshStandardNodeMaterial()
  {
    const y = P.y, x = P.x
    const n1 = mx_noise_float(P.mul(vec3(0.9, 1.3, 1))), n2 = mx_noise_float(P.mul(vec3(6, 1.3, 5)))
    const stripe = smoothstep(0.012, 0, y.sub(1.98).abs().sub(0.17))
    const thin = smoothstep(0.012, 0, y.sub(1.68).abs().sub(0.035))
    let c: N = mix(color('#7c1f14'), color('#d9c9a0'), stripe.max(thin))
    c = mix(c, color('#5d5549'), smoothstep(3.55, 3.72, y))
    c = mix(c, color('#8a6a45'), smoothstep(1.9, 0.9, y).mul(0.55).add(n2.mul(0.14)).add(n1.mul(0.14)).clamp(0, 0.8))
    // flies and dust on the face of it
    c = mix(c, color('#3a2a1c'), smoothstep(-0.5, 0.1, x).mul(smoothstep(0.05, 0.5, n2)).mul(0.35))
    red.colorNode = c.mul(float(1).sub(dusk.mul(0.6)))
    red.roughnessNode = float(0.42).add(n1.mul(0.15))
    red.normalNode = dents(1.2, 0.014)
    red.aoNode = smoothstep(0.7, 1.7, y).mul(0.5).add(0.5)
    red.emissiveNode = mirrored(air, normalWorld, 0.6)
  }
  const engineMats: Record<string, THREE.Material> = { ...mats }
  const plain = (m: any) => { const c = m.clone(); c.positionNode = null; return c }
  for (const name of ['metal', 'glass', 'bright', 'inside', 'lamp']) engineMats[name] = plain(mats[name])
  engineMats.paint = red
  const engine = new THREE.Group()
  for (const [name, g] of Object.entries(loco())) {
    const mesh = new THREE.Mesh(g, engineMats[name])
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    engine.add(mesh)
  }
  root.add(engine)

  // --- the end of it: the gangway shut, the cross and the board that say nothing follows, and one red lamp
  const tail = new THREE.Group()
  tail.position.x = coachX(COACHES - 1) - COACH.body / 2
  {
    const k = kit(), yellow = '#d9a514', shut = -0.44
    k.box('metal', 0.04, 2.12, 1.06, shut, 2.33, 0, '#665a48')
    for (let i = 0; i < 13; i++) k.box('metal', 0.02, 0.03, 1.0, shut - 0.025, 1.4 + i * 0.156, 0, '#3f362b')
    for (const e of [-1, 1]) k.box('metal', 0.012, 1.24, 0.1, shut - 0.04 - e * 0.004, 2.44, 0, yellow, { turn: [e * 0.72, 0, 0] })
    k.box('metal', 0.02, 0.3, 0.38, -0.1, 1.62, 0.9, yellow)
    k.box('metal', 0.1, 0.05, 0.05, -0.05, 1.72, 0.9, '#1c1916')
    k.box('metal', 0.008, 0.2, 0.034, -0.114, 1.62, 0.78, '#17130f')
    k.box('metal', 0.008, 0.034, 0.11, -0.114, 1.537, 0.818, '#17130f')
    for (const e of [-1, 1]) k.box('metal', 0.008, 0.21, 0.034, -0.114, 1.62, 0.96 + e * 0.034, '#17130f', { turn: [e * 0.33, 0, 0] })
    k.box('metal', 0.12, 0.24, 0.2, -0.06, 2.12, 0.9, '#23201c')
    const mesh = new THREE.Mesh(k.done().metal, engineMats.metal)
    mesh.receiveShadow = true
    tail.add(mesh)
  }
  const ember = uniform(1)
  const lit = new THREE.MeshBasicNodeMaterial()
  lit.colorNode = vec3(1, 0.035, 0.012).mul(ember).mul(5)
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.04, 20).rotateZ(Math.PI / 2), lit)
  lens.position.set(-0.13, 2.12, 0.9)
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
  ;(glow.material as any).colorNode = vec3(1, 0.06, 0.02).mul(pow(float(1).sub(uv().sub(0.5).length().mul(2)).clamp(0, 1), 3)).mul(ember)
  glow.position.set(-0.2, 2.12, 0.9)
  glow.renderOrder = 5
  tail.add(lens, glow)
  root.add(tail)

  // The headlight is a star long before the engine is a shape.
  const flare = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
  {
    const d = uv().sub(0.5).length().mul(2)
    ;(flare.material as any).colorNode = vec3(1, 0.86, 0.6).mul(pow(float(1).sub(d).clamp(0, 1), 3).mul(1.4).add(pow(float(1).sub(d).clamp(0, 1), 14).mul(16))).mul(lampOn)
  }
  flare.renderOrder = 5
  flare.frustumCulled = false
  st.scene.add(flare)

  return {
    root, cabin, engine, indoors,
    step(at: number, evening: number) {
      const nose = at
      noseAt.value = at
      root.position.x = nose
      const near = nose > -1500 && nose < 1100
      root.visible = near || st.frame < 12
      const dx = nose
      const dist = Math.hypot(dx, TRACK_Z)
      flare.visible = nose > -1500 && nose < 1
      flare.position.set(nose + 0.3, RAIL_Y + 2.06, TRACK_Z)
      flare.quaternion.copy(st.camera.quaternion)
      // It throws forwards: from the side it is only a lens.
      const facing = Math.max(0, Math.min(1, (-dx / dist - 0.35) / 0.6))
      flare.scale.setScalar((0.5 + dist * 0.02) * facing + 0.001)
      lampOn.value = 0.5 + 0.5 * facing
      // The red one only shines backwards, and by day it is no more than a lamp that is on.
      const behind = nose + tail.position.x
      glow.visible = behind > 0.5
      glow.quaternion.copy(st.camera.quaternion)
      glow.scale.setScalar(0.7 + Math.max(0, behind) * 0.014)
      ember.value = 0.55 + 0.75 * dusk.value
      const k = Math.max(0, Math.min(1, (evening - 1.1) / 0.8))
      dusk.value = k * k * (3 - 2 * k)
      cabin.value = Math.max(0, Math.min(1, (evening - 1.05) / 0.7)) * 0.62
    },
  }
}
export type Train = ReturnType<typeof train>
