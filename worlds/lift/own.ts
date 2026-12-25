import * as THREE from 'three/webgpu'
import { positionGeometry, vec3 } from 'three/tsl'
import type { Hand, HandPose, SkinTone, Sleeve } from '@core/hand'
import type { PersonId } from '@core/people'

type N = any
/** Skin and cloth at the wrist, as they are in each person's own picture. No cloth means short sleeves, or rolled up. */
const WRIST: Partial<Record<PersonId, readonly [skin: string, kind?: Exclude<Sleeve, 'none'>, cloth?: string]>> = {
  nila: ['#af7b58'], june: ['#b4784c'], tara: ['#bf8367'], ravi: ['#a26f4d'],
  dev: ['#925f41', 'shirt', '#1e1d19'], kabir: ['#9a6844', 'shirt', '#d0c9ba'], appa: ['#986646', 'shirt', '#5c5d56'],
  arjun: ['#a97551', 'shirt', '#d7d7d7'], gopal: ['#a06e4d', 'shirt', '#c9cbd3'], asha: ['#b3805c', 'shirt', '#242521'],
  ines: ['#ab7144', 'shirt', '#1a1a1a'], farah: ['#aa7555', 'shirt', '#6c5c37'], helen: ['#b3795e', 'shirt', '#3c1b17'],
  mei: ['#b77c5f', 'shirt', '#d7a098'], thomas: ['#a56b52', 'shirt', '#443d35'], kofi: ['#583827', 'shirt', '#2e3337'],
  amma: ['#ac7956', 'sweater', '#52463a'], meera: ['#be815b', 'sweater', '#312017'], kavya: ['#b58260', 'sweater', '#b4b6aa'],
  rohan: ['#ad7b58', 'sweater', '#a8947d'], imran: ['#7a4b2c', 'sweater', '#002d6b'], ken: ['#ba7c4d', 'sweater', '#6b221f'],
}
/** You compare it with yourself in the steel, and the steel gives back about this much of what it is given. */
const DIM = 0.6
/** What the shared hand's skins come out as in plain white light. */
const TONES: readonly [SkinTone, string][] = [['fair', '#d6a790'], ['olive', '#bb8c71'], ['brown', '#95684d'], ['deep', '#6b4735']]
const light = (c: THREE.Color) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11

/** The hand in front of you belongs to whoever you are in the steel. */
export function wrist(id: PersonId) {
  const [skin, kind, cloth] = WRIST[id] ?? ['#a97551', 'shirt', '#5c5d56']
  const want = new THREE.Color(skin).multiplyScalar(DIM)
  let tone: SkinTone = 'brown', from = new THREE.Color(), off = Infinity
  for (const [t, hex] of TONES) { const c = new THREE.Color(hex), d = Math.abs(Math.log(light(want) / light(c))); if (d < off) { off = d; tone = t; from = c } }
  return { skin: tone, sleeve: kind ?? 'none', sleeveColor: cloth && new THREE.Color(cloth).multiplyScalar(DIM), sleeveLength: 0.5, tint: new THREE.Color(want.r / from.r, want.g / from.g, want.b / from.b), gloss: Math.min(0.6, 0.26 + light(want) * 2.2) } as const
}

/**
 * The last of the way from the nearest of four skins to this one. The hand lights itself from its own notes, so those change
 * too. A lamp this near shines more off dark skin than the skin gives back itself, and turns it grey: hence `gloss`.
 */
export function tinted(h: Hand, by: THREE.Color, gloss: number) {
  const k: N = vec3(by.r, by.g, by.b)
  // dark cloth goes pale at its edges this close under a lamp
  h.root.traverse((o) => { if (o.name === 'sleeve') ((o as THREE.Mesh).material as THREE.MeshPhysicalNodeMaterial).specularIntensity = 0.08 })
  // a sharply bent wrist pushes the arm through its cuff: past the hem there is no arm to see
  const sleeve = h.root.getObjectByName('sleeve') as THREE.Mesh | undefined
  if (sleeve) {
    const p = sleeve.geometry.attributes.position
    let hem = Infinity
    for (let i = 0; i < p.count; i++) hem = Math.min(hem, p.getZ(i))
    ;(h.material as N).maskNode = (positionGeometry as N).z.lessThan(hem + 0.014)
  }
  for (const m of [h.material, h.nails] as N[]) {
    if (m.colorNode) m.colorNode = vec3(m.colorNode).mul(k)
    if (m.specularIntensityNode) m.specularIntensityNode = m.specularIntensityNode.mul(gloss)
    const model = m.setupLightingModel
    m.setupLightingModel = function (...a: unknown[]) {
      const lights = model.apply(this, a), was = lights.f
      if (was) lights.f = () => { const f = was(); return { ...f, albedo: f.albedo.mul(k), shine: f.shine.mul(gloss), fuzz: f.fuzz.mul(gloss) } }
      return lights
    }
    m.needsUpdate = true
  }
}

/** A phone in a right hand, screen towards you: where the wrist is behind it, in the phone's own metres, and what the fingers do. */
export const GRIP = {
  at: new THREE.Vector3(0.072, -0.064, -0.034),
  /** how far the fingers lean over to the left of straight up, then tip and roll of the palm */
  lean: 0.95, tip: 0, roll: 0.3,
  pose: { thumb: { out: 38, drop: 20, roll: 50, mcp: 12, ip: 18 }, index: { mcp: 8, pip: 22, dip: 12, spread: 4 }, middle: { mcp: 28, pip: 54, dip: 30, spread: 0 }, ring: { mcp: 32, pip: 60, dip: 34, spread: -3 }, pinky: { mcp: 36, pip: 60, dip: 34, spread: -7 }, cup: 0.45, wrist: 4 } as HandPose,
}
const X = new THREE.Vector3(), Y = new THREE.Vector3(0, 0, -1), Z = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler()
/** Puts the hand round the phone, wherever the phone is. */
export function clasp(hand: THREE.Object3D, phone: THREE.Object3D) {
  Z.set(Math.sin(GRIP.lean), -Math.cos(GRIP.lean), 0)
  hand.quaternion.copy(phone.quaternion).multiply(Q.setFromRotationMatrix(M.makeBasis(X.crossVectors(Y, Z), Y, Z))).multiply(Q.setFromEuler(E.set(GRIP.tip, 0, GRIP.roll)))
  hand.position.copy(GRIP.at).applyQuaternion(phone.quaternion).add(phone.position)
}
