import * as THREE from 'three/webgpu'
import {
  cameraPosition, cameraViewMatrix, clamp, dot, EnvironmentBRDF, exp, float, log2, max, mix, normalView, normalWorld, positionViewDirection,
  positionWorld, reflect, roughness, smoothstep, specularColorBlended, specularF90, transformDirection, uniform, vec2, vec3,
} from 'three/tsl'
import { CABINET, GLASS, HX, HY } from './place'

/**
 * The tube as a light. It is one rectangle of phosphor, and every surface asks the picture itself what colour falls
 * on it: a hand near the glass gets the patch in front of it, a wall across the room gets the whole picture blurred.
 */
export class TubeLight extends THREE.SpotLight {
  picture: any
  /** How much of its light comes back off the floor, the ceiling and whoever is watching. */
  bounce = uniform(9)
  /** How far a small light reaches when it is the only one. */
  lift = uniform(1)
  /** Skin swallows blue, so a green glow on it turns to mustard unless it is told otherwise. */
  cool = uniform(new THREE.Color(1, 1, 1))
  /** What the window across the room still gives when the picture is gone. */
  dusk = uniform(0)
  /** The unsteadiness of snow, as a whole room feels it. Around 1. */
  breath = uniform(1)
  constructor(picture: any) {
    super('#ffffff', 1, 0, 1.0, 0.3, 2)
    this.picture = picture
    this.name = 'tube'
    // The shadow is thrown from deep inside the set, which is where this much light seems to come from.
    this.position.set(GLASS.x, GLASS.y, GLASS.z - 0.34)
    this.target.position.set(GLASS.x, GLASS.y, GLASS.z + 2)
    this.castShadow = true
    this.shadow.mapSize.set(1024, 1024)
    this.shadow.bias = -0.002
    this.shadow.radius = 5
    this.shadow.camera.near = 0.36
    this.shadow.camera.far = 6
    this.shadow.intensity = 0.8
  }
}

const AREA = 4 * HX * HY

class TubeLightNode extends (THREE as any).AnalyticLightNode {
  static get type() { return 'TubeLightNode' }

  setupDirect() {
    const p: any = positionWorld.sub(vec3(GLASS.x, GLASS.y, GLASS.z))
    const n = normalWorld
    const z = max(p.z, 0)
    const far = z.div(z.add(0.2))
    const lean = p.xy.add(n.xy.mul(z))
    const spot = mix(clamp(lean, vec2(-HX, -HY), vec2(HX, HY)), vec2(0), far)
    const to = vec3(spot, 0).sub(p)
    const d2 = dot(to, to).max(1e-5)
    const d = d2.sqrt()
    // the frame grips the edge of the glass, and light that is caught in the glass comes out there
    const edge = smoothstep(-0.014, -0.008, max(p.xy.abs().sub(vec2(HX, HY)).x, p.xy.abs().sub(vec2(HX, HY)).y)).mul(exp(max(p.z, 0).div(-0.025))).mul((this as any).light.lift.sub(1)).mul(0.9)
    const facing = clamp(p.z.add(0.012).div(d).max(edge), 0, 1)
    const uv = spot.div(vec2(HX * 2, -HY * 2)).add(0.5)
    const lod = clamp(log2(d.mul(1.7).div(HX * 2).mul(720).max(1)).max(edge.mul(12).min(5.8)), 2, 9)
    const light = (this as any).light.picture.sample(uv).level(lod).rgb
    // An eye forgives what a sensor would not: the room is lifted a long way toward the brightness of the picture,
    // the hand at the glass hardly at all.
    const lifted = smoothstep(0.08, 1.7, d).mul(130).add(5.5).mul((this as any).light.lift.sub(1).mul(smoothstep(0.003, 0.035, d)).add(1))
    const lightColor = light.mul(lifted).mul((this as any).light.breath).mul((this as any).light.cool).mul((this as any).colorNode).mul(facing.mul(AREA).div(d2.add(AREA / Math.PI)))
    const inward = vec3(p.x.negate().mul(smoothstep(HX - 0.014, HX - 0.008, p.x.abs())), p.y.negate().mul(smoothstep(HY - 0.014, HY - 0.008, p.y.abs())), -0.02)
    const lightDirection = transformDirection(mix(to.div(d), inward.normalize(), edge.mul(4).min(1)), cameraViewMatrix)
    return { lightColor, lightDirection }
  }

  setup(builder: any) {
    const { lightingModel, reflectedLight } = builder.context
    // the glass does not light itself: what it shows is already the light
    if (builder.material?.userData?.isTube) return
    const self = this as any
    self.colorNode = self.baseColorNode || self.colorNode
    if (self.light.castShadow && builder.object.receiveShadow) self.setupShadow(builder)
    const { lightColor, lightDirection } = self.setupDirect()
    builder.context.irradiance.addAssign(returned(self.light))

    if (builder.material?.userData?.isStrand) { lightingModel.direct({ lightColor: lightColor.mul(0.4), lightDirection, lightNode: this, reflectedLight }, builder); return }

    // On polish a lamp this size is a picture lying in the wood, not a dot.
    const polish = smoothstep(0.62, 0.3, roughness)
    const spec = vec3(0).toVar()
    lightingModel.direct({ lightColor, lightDirection, lightNode: this, reflectedLight: { directDiffuse: reflectedLight.directDiffuse, directSpecular: spec } }, builder)
    reflectedLight.directSpecular.addAssign(spec.mul(polish.oneMinus()))
    reflectedLight.directSpecular.addAssign(mirrored(self.light.picture, normalWorld, roughness).mul(polish).mul(self.colorNode).mul(
      (EnvironmentBRDF as any)({ dotNV: normalView.dot(positionViewDirection).clamp(), specularColor: specularColorBlended, specularF90, roughness }),
    ))
  }
}
;(TubeLight as any).registerNode(TubeLightNode)

/** The middle and half size of the set, seen from the front: what stands between the lit room and the wall behind. */
const BODY = [0.072, CABINET + 0.228, 0.298, 0.228]

/**
 * The screen faces away from the wall, so everything on it is second hand: the picture lights the rug, the ceiling and
 * a pale pair of pyjamas, and those light the wallpaper. Two soft lamps stand in for them, both coloured by the picture.
 */
function returned(light: any) {
  const at: any = positionWorld
  const n: any = normalWorld
  const from = (x: number, y: number, z: number, wrap: number, near: number) => {
    const to: any = vec3(x, y, z).sub(at)
    const d2 = dot(to, to)
    return clamp(dot(n, to.div(d2.sqrt())).add(wrap).div(1 + wrap), 0, 1).div(d2.add(near))
  }
  // left and right of the picture are never equally bright, so neither are the two sides of the room
  const side = clamp(at.x.mul(0.35).add(0.5), 0.15, 0.85)
  const colour = light.picture.sample(vec2(side, 0.5)).level(7).rgb
  // the watcher's glow is stopped by the set, softly, because the watcher is wide
  const to: any = vec3(-0.2, 1.0, 1.5).sub(at)
  const k = float(-0.16).sub(at.z).div(to.z.max(0.05))
  const cross = at.xy.add(to.xy.mul(k)).sub(vec2(BODY[0], BODY[1])).abs()
  const wide = k.mul(0.42).add(0.015)
  const hidden: any = (smoothstep as any)(vec2(BODY[2], BODY[3]).add(wide), vec2(BODY[2], BODY[3]).sub(wide), cross)
  const open = hidden.x.mul(hidden.y).mul(smoothstep(0, 0.06, k)).mul(-0.86).add(1)
  // Whoever reaches out stands between the lit room and their own arm, so against the snow it is mostly outline.
  const reaching = smoothstep(0.0, 0.14, at.z).mul(smoothstep(0.55, 0.63, at.y)).mul(smoothstep(1.3, 0.8, at.z)).mul(-0.74).add(1)
  const pale = vec3(0.7, 0.88, 1.08)
  // the paper on the wall is what an eye used to the dark reads the flicker from
  const paper = smoothstep(-0.1, -0.26, at.z).mul(2.4).add(1)
  // it pools round the set and dies toward the corners
  const pool = exp(at.x.sub(0.05).pow(2).mul(0.8).add(at.y.sub(0.95).pow(2).mul(1)).negate())
  // The street lamp comes from the side and leaves the near half of an arm black. The window is what fills that half in.
  const to2: any = vec3(1.0, 1.5, 2.4).sub(at).normalize()
  const dim = vec3(0.62, 0.8, 1).mul(clamp(dot(n, to2).add(0.45).div(1.45), 0, 1)).mul(smoothstep(0.02, 0.2, at.z)).mul(light.dusk)
  return dim.add(colour.mul(light.breath).mul(light.bounce).mul(paper).mul(pool).mul(reaching).mul(from(-0.2, 1.0, 1.5, 0.25, 0.7).mul(open).add(from(0.1, 2.35, 0.9, 0.35, 1.4).mul(0.9)).mul(pale)))
}

/** What a surface with this normal and roughness sees of the picture when you look at it. */
export function mirrored(picture: any, normal: any, rough: any) {
  const p: any = positionWorld.sub(vec3(GLASS.x, GLASS.y, GLASS.z))
  const view = positionWorld.sub(cameraPosition).normalize()
  const r: any = reflect(view, normal)
  const t = p.z.negate().div(r.z.min(-1e-3))
  const hit = p.add(r.mul(t))
  const wide = rough.mul(rough).mul(t).mul(1.1).add(0.004)
  const inside: any = (smoothstep as any)(vec2(HX, HY).add(wide), vec2(HX, HY).sub(wide), hit.xy.abs())
  const uv = hit.xy.div(vec2(HX * 2, -HY * 2)).add(0.5)
  const lod = clamp(log2(wide.mul(2).div(HX * 2).mul(720).max(1)), 0, 9)
  return picture.sample(clamp(uv, 0, 1)).level(lod).rgb.mul(inside.x).mul(inside.y).mul(smoothstep(0, -0.02, r.z)).mul(smoothstep(0, 0.01, p.z))
}
