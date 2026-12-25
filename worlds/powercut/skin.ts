// Skin beside a flame. The hands of @core/hand answer to daylight and lamps; in an eye opened wide for the dark, a
// flame a hand's breadth away made one salmon cut-out of them. Here the light they get is held to what skin can show.
import * as THREE from 'three/webgpu'
import { cameraViewMatrix, dFdx, dFdy, float, mix, normalGeometry, normalViewGeometry, normalize, positionGeometry, positionView, positionWorld, smoothstep, texture, uniform, uv, vec3, vec4 } from 'three/tsl'
import { loadMaps, type SkinMaps } from '@core/hand/maps'

const u = {
  at: uniform(new THREE.Vector3()), fire: uniform(0),
  plate: uniform(new THREE.Vector3()), up: uniform(new THREE.Vector3(0, 1, 0)), held: uniform(0),
  /** How bright skin comes out a finger's length from the flame, how fast that falls away along the arm (1 is what light really does), and what the plate and the thick of a finger let by. */
  most: uniform(10), fall: uniform(0.38), leak: uniform(0.13), through: uniform(0.8),
  /** How steep the folds stand, how dark a crease and a vein lie, how far light wanders under the surface, how far the tendons stand out. */
  fold: uniform(1.6), crease: uniform(0.36), vein: uniform(0.8), wander: uniform(0.45), cord: uniform(1.3),
  /** What is left of the room's light on the side away from the flame. */
  dim: uniform(0.42),
}
export const skinTune = u

/** `flame` is where the light is, `fire` its strength times how far the eye is open; `plate` is what hangs between it and a palm. */
export function besideFlame(flame: THREE.Vector3, fire: number, plate: THREE.Object3D, held: boolean) {
  u.at.value.copy(flame); u.fire.value = fire
  u.up.value.set(0, 1, 0).applyQuaternion(plate.quaternion); u.plate.value.copy(plate.position).addScaledVector(u.up.value, HIGH); u.held.value = held ? 1 : 0
}

/** The plate's rim, how wide and how far above its underside. */
const RIM = 0.077, HIGH = 0.0125
/** Red light finds its way round the edge of a shadow in skin, but not through a brass plate. */
function past(): any {
  const p: any = positionWorld, to: any = (u.at as any).sub(p)
  const down = to.dot(u.up), s = (u.plate as any).sub(p).dot(u.up).div(down.abs().max(1e-3))
  const off = p.add(to.mul(s.clamp(0, 1))).sub(u.plate).length()
  // the flame is a couple of centimetres tall, so the further below the plate, the softer its edge
  const soft = s.mul(0.03).add(0.004)
  const hidden = smoothstep(soft.negate(), soft, float(RIM).sub(off)).mul(smoothstep(0, 0.02, s)).mul(u.held)
  return float(1).sub(hidden)
}

/** By one small flame a crease is a dark line: what falls into it does not come out again. Veins lie cooler and darker. */
function lines(maps: SkinMaps): any {
  const deep: any = smoothstep(0.02, -0.75, (texture(maps.cavity, uv()) as any).r.sub(0.5).mul(2)), vessel: any = (texture(maps.tone, uv()) as any).b
  return mix(vec3(1), vec3(0.42, 0.3, 0.26), deep.mul(u.crease)).mul(mix(vec3(1), vec3(0.6, 0.8, 0.95), vessel.mul(u.vein)))
}
/** Light on skin 6 cm from the candle, with the eye as open as it is when one carries it. */
const FULL = 230

/** The shared arm is bare above the hand. Under a hand that holds something up, two tendons stand out on the inside of the wrist, and a vein beside them. */
function sinews() {
  const p: any = positionGeometry, x: any = p.x, z: any = p.z
  const inner: any = smoothstep(-0.15, -0.7, (normalGeometry as any).y)
  /** A ridge along the arm: how high it is here, and how fast it climbs sideways. */
  const line = (at: any, wide: number, tall: number, where: any) => {
    const d = x.sub(at).div(wide), v = d.mul(d).negate().exp().mul(where)
    return { v, climb: v.mul(d).mul(-2 * tall / wide) }
  }
  const along: any = smoothstep(-0.004, 0.018, z).mul(smoothstep(0.125, 0.05, z)).mul(inner)
  const one = line(z.mul(0.03).add(0.0035), 0.0026, 0.0019, along), two = line(z.mul(-0.06).sub(0.0062), 0.0031, 0.0016, along)
  const between = line(z.mul(-0.015).sub(0.0013), 0.0022, 0, along)
  const vein = line(z.mul(38).sin().mul(0.0032).add(0.0145).sub(z.mul(0.08)), 0.0019, 0.0008, smoothstep(0.012, 0.035, z).mul(smoothstep(0.2, 0.13, z)).mul(inner))
  // which way "sideways" points in the picture, however the arm is turned
  const px: any = dFdx(positionView), py: any = dFdy(positionView), n: any = normalViewGeometry, a: any = py.cross(n), b: any = n.cross(px), det: any = px.dot(a)
  const side: any = a.mul(dFdx(x)).add(b.mul(dFdy(x))).mul(det.sign()).div(det.abs().max(1e-12))
  return {
    lean: side.mul(one.climb.add(two.climb).add(vein.climb)).mul(u.cord).toVar(),
    tint: mix(vec3(1), vec3(0.62, 0.5, 0.45), between.v.mul(u.cord).mul(0.55)).mul(mix(vec3(1), vec3(0.62, 0.78, 0.86), vein.v.mul(u.cord).mul(0.6))),
  }
}
const steep = (n: any, form: any): any => normalize(form.add(n.sub(form).mul(u.fold)))

export async function ofSkin(m: any) {
  const bare = m.name === 'skin', cords = bare ? sinews() : null
  const drawn: any = cords ? lines(await loadMaps()).mul(cords.tint).toVar() : float(1)
  const bent = (n: any): any => cords ? normalize(n.sub(cords.lean)) : n
  // What comes back off the room and the plate has no direction of its own, so the side of an arm away from the flame was
  // one flat brown. It comes from where the flame is, mostly, and there is less of it towards the elbow.
  const away: any = (u.at as any).sub(positionWorld), far: any = away.length(), way: any = (cameraViewMatrix as any).mul(vec4(away.div(far), 0)).xyz
  const round: any = bent(steep(m.normalNode, normalViewGeometry)).dot(way).mul(0.5).add(0.5)
  const back: any = mix(u.dim, 1, round).mul(1.5).mul(smoothstep(0.34, 0.03, far).mul(0.88).add(0.12))
  m.colorNode = m.colorNode.mul(drawn).mul(mix(float(1), back, smoothstep(0, 0.4, u.fire)))
  const make = m.setupLightingModel
  m.setupLightingModel = () => {
    const model = make.call(m), flesh = model.f
    model.f = () => {
      const f = flesh(), d2: any = away.dot(away), open: any = past().toVar()
      // An eye takes in a hand and what is behind it at once. Near the flame it would all be white, so the steps are made smaller, not cut off.
      const e: any = (u.fire as any).div(d2.add(0.006)).max(1e-3).toVar()
      const k: any = mix(u.leak, 1, open).mul(u.most).mul(e.div(FULL).pow(u.fall)).div(e).toVar()
      return {
        ...f, form: bent(f.form), fold: bent(steep(f.fold, f.form)), fine: bent(steep(f.fine, f.form)), scatter: f.scatter.mul(u.wander), albedo: f.albedo.mul(drawn).mul(k),
        shine: f.shine.mul(k).mul(0.7), film: f.film.mul(k), fuzz: f.fuzz.mul(k), rough: f.rough.max(0.6), depth: f.depth.max(0.0042), glow: f.glow.mul(u.through),
      }
    }
    return model
  }
}
