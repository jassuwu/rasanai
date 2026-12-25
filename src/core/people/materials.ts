import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'

// The node types cannot follow maths built up in pieces, so the shading language stays untyped here.
const {
  attribute, cross, diffuseColor, dot, faceDirection, float, Fn, fract, fwidth, max, mix, modelWorldMatrix, normalLocal, normalMap, normalView, normalViewGeometry, normalWorldGeometry, positionViewDirection, positionWorld,
  pow, screenCoordinate, smoothstep, tangentView, bitangentView, texture, transformNormalToView, uniform, uv, vec2, vec3, vec4,
} = TSL as Record<string, any>

type N = any
const sat = (x: N): N => x.clamp(0, 1)
const PI1 = 1 / Math.PI

/** x: sky visibility, y: thickness. Baked per vertex in the bind pose. */
const baked: N = attribute('color', 'vec4')

function ggx(n: N, l: N, v: N, rough: N, f0: N): N {
  const h = l.add(v).normalize()
  const nl = sat(dot(n, l)), nv = sat(dot(n, v)).add(1e-3), nh = sat(dot(n, h)), vh = sat(dot(v, h))
  const a = rough.mul(rough), a2 = a.mul(a)
  const d = a2.mul(PI1).div(nh.mul(nh).mul(a2.sub(1)).add(1).pow(2).max(1e-6))
  const g = float(0.5).div(mix(nl.mul(nv).mul(2), nl.add(nv), a).max(1e-4))
  const f = f0.add(float(1).sub(f0).mul(float(1).sub(vh).pow(5)))
  return d.mul(g).mul(f).mul(nl)
}

interface Parts { skin?: N; hair?: N; cloth?: N; strand?: N; thin?: N; dull?: N; rough: N; ao: N; card?: boolean; shine?: N }

/** Each part answers every light in its own way; ambient and environment light stay three's. */
class PeopleLight extends THREE.PhysicalLightingModel {
  constructor(private p: Parts) { super() }
  direct({ lightDirection: L, lightColor, reflectedLight }: any, _builder?: any) {
    const { skin, hair, cloth, strand, thin, dull, rough, ao, card, shine } = this.p
    const n: N = normalView, g: N = normalViewGeometry, V: N = positionViewDirection
    const c: N = diffuseColor.rgb
    const crease = sat(ao.mul(1.7))
    let diffuse: N = vec3(0), spec: N = vec3(0)
    if (skin) {
      // Red light travels furthest under skin: it sees a softer normal and wraps further round the terminator.
      const nl: N = vec3(dot(mix(g, n, 0.3), L), dot(mix(g, n, 0.62), L), dot(mix(g, n, 0.88), L))
      const w: N = vec3(0.2, 0.115, 0.08)
      const d = sat(nl.add(w).div(w.add(1))).pow(w.mul(1.4).add(1))
      const deep = pow(c.max(1e-4), mix(vec3(0.96, 1.08, 1.12), vec3(1), smoothstep(0, 0.45, d.g)))
      let s: N = deep.mul(d)
      if (thin) {
        const through = sat(dot(V, L.add(g.mul(0.35)).negate())).pow(3).mul(0.8).add(sat(dot(g, L).negate()).mul(0.22))
        s = s.add(c.mul(vec3(1, 0.32, 0.18)).mul(through).mul(float(1).sub(thin).pow(2)))
      }
      const oil = ggx(n, L, V, rough.mul(0.8), float(0.028)).mul(0.48).add(ggx(mix(g, n, 0.6).normalize(), L, V, rough.mul(1.35).min(0.9), float(0.028)).mul(0.42))
      diffuse = diffuse.add(s.mul(skin))
      spec = spec.add(vec3(oil).mul(skin).mul(crease))
    }
    if (hair) {
      const at = (shift: number, sharp: number) => {
        const t = strand.add(n.mul(shift)).normalize()
        const th = dot(t, L.add(V).normalize())
        return float(1).sub(th.mul(th)).max(0).sqrt().pow(sharp).mul(smoothstep(-0.9, 0.1, th.negate().add(0.2)))
      }
      const wrap = sat(dot(n, L).add(0.35).div(1.35))
      const along = float(1).sub(dot(strand, L).pow(2)).max(0).sqrt()
      const lit = wrap.mul(along.mul(0.6).add(0.4))
      const fine = sat(dot(c, vec3(0.3, 0.59, 0.11)).mul(9)).mul(1.1).add(0.25)
      // The outer shine is colourless on a real hair, but on a head it breaks up between the strands and mostly comes back tinted.
      // Left white and wide it lay on dark hair like dust on a stone.
      const glint = at(0.07, 110).mul(mix(vec3(0.014), c.mul(0.7), 0.5)).mul(fine).add(c.add(0.0015).mul(at(-0.1, 16)))
      let s: N = c.mul(lit).mul(1.25)
      if (card) s = s.add(c.mul(sat(dot(V, L.negate())).pow(5)).mul(1.6))
      diffuse = diffuse.add(s.mul(hair))
      spec = spec.add(vec3(glint).mul(dull ?? float(1)).mul(wrap).mul(hair).mul(crease).mul(PI1 * 2.2))
    }
    if (cloth) {
      const d = sat(dot(n, L).add(0.08).div(1.08))
      const fuzz = float(1).sub(sat(dot(n, V))).pow(3).mul(d).mul(0.3)
      diffuse = diffuse.add(c.mul(d).add(c.mul(fuzz)).mul(cloth))
      spec = spec.add(vec3(ggx(n, L, V, rough, mix(float(0.016), float(0.06), shine ?? float(0)))).mul(cloth).mul(crease))
    }
    reflectedLight.directDiffuse.addAssign(diffuse.mul(PI1).mul(lightColor).mul(mix(float(1), crease, 0.35)))
    reflectedLight.directSpecular.addAssign(spec.mul(lightColor))
  }
  /** A room lies on hair as a soft shine, not only its lamps. Without it every dark head is a black hole on its shaded side. */
  indirect(builder: any) {
    super.indirect(builder)
    const { hair, strand, ao } = this.p
    if (!hair || !strand) return
    const { irradiance, reflectedLight } = builder.context
    const across = float(1).sub(dot(strand, positionViewDirection).pow(2)).max(0)
    reflectedLight.indirectSpecular.addAssign(irradiance.mul(vec3(0.024, 0.0215, 0.02)).mul(across.pow(2).mul(0.85).add(0.15)).mul(hair).mul(ao))
  }
}

class PeopleMaterial extends THREE.MeshPhysicalNodeMaterial {
  parts: Parts | null = null
  light: THREE.LightingModel | null = null
  setupLightingModel(): any { return this.light ?? new PeopleLight(this.parts!) }
}

/** frame count, so the hair's dither turns into smooth edges under temporal anti-aliasing */
const frame: N = uniform(0).onFrameUpdate(({ frameId }: any) => frameId % 16)
const dither: N = Fn(() => fract(fract(dot(screenCoordinate.xy.add(frame.mul(5.588238)), vec2(0.06711056, 0.00583715))).mul(52.9829189)))

/**
 * Strand direction in view space, root to tip, and how sure we are of it. The flow map only knows an angle modulo a
 * half turn, and three turns tangents over on back faces, so the way hair grows is baked per vertex and settles the sign.
 */
function strands(flow?: THREE.Texture): { strand: N; sure: N } {
  const grows = baked.zw.mul(2).sub(1)
  if (!flow) return { strand: tangentView.mul(grows.x).add(bitangentView.mul(grows.y)).mul(faceDirection).normalize(), sure: float(0.6) }
  const map: N = texture(flow, uv())
  const f = map.rg.mul(2).sub(1)
  const half = f.y.atan(f.x).mul(0.5)
  const d = vec2(half.cos(), half.sin())
  const strand = tangentView.mul(d.x).add(bitangentView.mul(d.y)).normalize()
  return { strand: strand.mul(dot(d, grows).lessThan(0).select(-1, 1)).mul(faceDirection), sure: smoothstep(0.12, 0.6, map.b) }
}
/** Hair shades itself softly, not in the hard shapes of its sheets: look for shadow a finger's breadth outside it. */
const outside = (amount: N): N => positionWorld.add(normalWorldGeometry.mul(amount))

export interface PersonMaterials { body: PeopleMaterial; head: PeopleMaterial; eyes: PeopleMaterial; hair?: PeopleMaterial; lashes?: PeopleMaterial; glasses?: THREE.Material }

export interface Maps { color: THREE.Texture; normal?: THREE.Texture; mask?: THREE.Texture; flow?: THREE.Texture }

export function materials(m: Record<string, Maps>, eye: { iris: number; eyeRadius: number; eyeL: number[] }, light: boolean, grown = false): PersonMaterials {
  const quality = (t?: THREE.Texture) => { if (t) t.anisotropy = light ? 2 : 8 }
  for (const k of Object.values(m)) { quality(k.color ?? undefined); quality(k.normal); quality(k.mask) }
  const ao: N = baked.x
  const warmCrease = mix(vec3(1), vec3(1, 0.84, 0.76), float(1).sub(ao).mul(0.6))

  // --- cloth and hands
  const body = new PeopleMaterial()
  {
    const k: N = texture(m.body.mask!, uv())
    const skin = k.g, shine = k.b
    body.colorNode = vec4(texture(m.body.color, uv()).rgb.mul(mix(vec3(1), warmCrease, skin)), 1)
    body.normalNode = normalMap(texture(m.body.normal!, uv()), vec2(1, 1))
    body.roughnessNode = k.r
    body.specularIntensityNode = mix(float(0.35), float(1), shine.max(skin.mul(0.6)))
    body.aoNode = ao
    body.parts = { skin, cloth: float(1).sub(skin), shine, rough: k.r.max(0.2), ao, thin: light ? undefined : baked.y }
  }
  // --- face, neck, ears, scalp
  const head = new PeopleMaterial()
  {
    const k: N = texture(m.head.mask!, uv())
    const skin = k.g, hair = k.b
    head.colorNode = vec4(texture(m.head.color, uv()).rgb.mul(mix(vec3(1), warmCrease, skin)), 1)
    head.normalNode = normalMap(texture(m.head.normal!, uv()), vec2(1, 1))
    head.roughnessNode = k.r
    head.specularIntensityNode = mix(float(0.4), float(0.7), skin)
    head.aoNode = ao
    const rest = sat(float(1).sub(skin).sub(hair))
    // brows, lashes and beards are short and matt; only the hair on the skull shines
    const at: N = attribute('position', 'vec3')
    // measurements are uniforms, so that everybody's head is one shader and a crowd compiles once
    const brow: N = uniform(new THREE.Vector2(eye.eyeL[1], eye.eyeL[2]))
    const front = smoothstep(brow.y.sub(0.05), brow.y.sub(0.02), at.z).mul(smoothstep(brow.x.add(0.085), brow.x.add(0.045), at.y))
    const dull = float(1).sub(front.mul(0.8))
    const { strand, sure } = strands(light ? undefined : m.head.flow)
    // a blurred mask: texel by texel, neighbours would land on different sides of a shadow's edge and sparkle
    head.receivedShadowPositionNode = outside(texture(m.head.mask!, uv()).level(light ? 3 : 5).b.mul(float(1).sub(front)).mul(0.026))
    head.parts = { skin, hair, cloth: rest, shine: rest, rough: k.r.mul(mix(float(1), float(1.12), skin)).max(0.2), ao, dull: dull.mul(sure), thin: light ? undefined : baked.y, strand }
  }
  const out: PersonMaterials = { body, head, eyes: eyes(m.eyes.color, eye.iris, eye.eyeRadius) }
  if (m.hair) {
    const map: N = texture(m.hair.color, uv())
    const cut = (sharp: number, soft: number) => sat(map.a.sub(0.5).div(max(fwidth(map.a).mul(sharp), soft)).add(0.5))
    const hair = new PeopleMaterial({ side: THREE.DoubleSide })
    hair.colorNode = vec4(map.rgb, cut(1.4, 0.35))
    ;(hair as any).alphaTestNode = dither().mul(0.96).add(0.02)
    // both sides of a card belong to the same head of hair, so no flipping (and normalViewGeometry itself cannot be used here)
    hair.normalNode = transformNormalToView(normalLocal).toVarying('v_hairNormal').normalize()
    hair.roughnessNode = float(0.6)
    hair.specularIntensityNode = float(0.35)
    hair.aoNode = ao
    const { strand, sure } = strands(light ? undefined : m.hair.flow)
    hair.receivedShadowPositionNode = outside(float(0.026))
    hair.parts = { hair: float(1), strand, dull: sure, rough: float(0.6), ao, card: true }
    out.hair = hair
    const lash = new PeopleMaterial({ side: THREE.DoubleSide })
    lash.colorNode = vec4(map.rgb.mul(0.25).min(0.04), sat(map.a.mul(1.5)))
    ;(lash as any).alphaTestNode = dither().mul(0.96).add(0.02)
    lash.roughnessNode = float(0.7)
    lash.specularIntensityNode = float(0.2)
    lash.parts = { cloth: float(1), rough: float(0.7), ao: float(1) }
    out.lashes = lash
  }
  if (grown) {
    // hairs drawn from the strip's own uv: uneven spacing, tapering, a slight lean
    const lash = new PeopleMaterial({ side: THREE.DoubleSide })
    const x: N = uv().x.mul(34).add(uv().y.mul(uv().x.sub(0.5)).mul(2.4))
    const cell = x.floor(), wob = fract(cell.mul(12.9898).sin().mul(43758.5453))
    const off = fract(x).sub(wob.mul(0.3).add(0.35)).abs()
    const width = float(1).sub(uv().y.div(wob.mul(0.45).add(0.55))).max(0).mul(0.2)
    lash.colorNode = vec4(vec3(0.012, 0.009, 0.008), sat(width.sub(off).div(max(fwidth(x), 0.04)).add(0.5)).mul(smoothstep(0, 0.02, width)))
    ;(lash as any).alphaTestNode = dither().mul(0.96).add(0.02)
    lash.roughnessNode = float(0.7)
    lash.specularIntensityNode = float(0.2)
    lash.parts = { cloth: float(1), rough: float(0.7), ao: float(1) }
    out.lashes = lash
  }
  if (m.glasses) {
    const map: N = texture(m.glasses.color, uv())
    const g = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, transparent: true, roughness: 0.12, metalness: 0 })
    g.colorNode = map.rgb
    g.opacityNode = map.a.max(0.06)
    out.glasses = g
  }
  return out
}

// ---------- eyes ----------

const turn = (q: N, v: N): N => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2))
const each = (key: string, v: THREE.Vector4): N => uniform(v).onObjectUpdate(({ object }: any) => object.userData[key])

class EyeLight extends THREE.PhysicalLightingModel {
  constructor(private e: { cornea: N; bowl: N; iris: N; ao: N }) { super() }
  direct({ lightDirection: L, lightColor, reflectedLight }: any) {
    const { cornea, bowl, iris, ao } = this.e
    const V: N = positionViewDirection, c: N = diffuseColor.rgb
    // The iris is a bowl under a lens: it is brightest on the side away from the light. The white is soft and bleeds.
    const white = sat(dot(normalView, L).add(0.3).div(1.3)), well = sat(dot(bowl, L).add(0.25).div(1.25)).mul(1.25)
    reflectedLight.directDiffuse.addAssign(c.mul(mix(white, well, iris)).mul(PI1).mul(lightColor).mul(ao))
    // The light is taken a little towards the viewer: brows and lids would otherwise hide every catchlight from above.
    const L2 = L.add(V.mul(0.55)).normalize()
    // a point of light alone would be smaller than a pixel: real ones have size, and eyes die without them
    const wet = ggx(cornea, L2, V, mix(float(0.24), float(0.2), iris), float(0.035)).mul(mix(float(0.8), float(3.6), iris)).add(ggx(cornea, L2, V, float(0.4), float(0.03)).mul(0.2))
    reflectedLight.directSpecular.addAssign(vec3(wet).mul(lightColor).mul(ao.mul(0.8).add(0.2)))
  }
}

/** The ball never turns. The gaze turns the picture on it, so the shade of the lids stays where the lids are. */
function eyes(map: THREE.Texture, irisSize: number, radius: number): PeopleMaterial {
  const mat = new PeopleMaterial()
  const irisR: N = uniform(irisSize), corneas: N = uniform(radius / 0.0078)
  const at: N = uv().sub(0.5).mul(vec2(2, -2))
  const rest: N = vec3(at, float(1).sub(dot(at, at)).max(0.0001).sqrt()).normalize()
  const left = attribute('position', 'vec3').x.greaterThan(0)
  const gaze: N = left.select(each('gazeL', new THREE.Vector4(0, 0, 0, 1)), each('gazeR', new THREE.Vector4(0, 0, 0, 1)))
  const frame: N = each('eyeFrame', new THREE.Vector4(0, 0, 0, 1))
  const back: N = vec4(gaze.xyz.negate(), gaze.w)
  const d: N = turn(back, rest).toVar()
  const view = (v: N): N => transformNormalToView(turn(frame, turn(gaze, v))).normalize()
  const V: N = positionViewDirection
  const r = d.xy.length()
  const iris = smoothstep(irisR.mul(1.06), irisR.mul(0.94), r)
  // looking through the cornea at an iris that sits a little behind it
  const vx = dot(V, view(vec3(1, 0, 0))), vy = dot(V, view(vec3(0, 1, 0))), vz = dot(V, view(vec3(0, 0, 1))).max(0.35)
  const depth = smoothstep(irisR.mul(1.02), irisR.mul(0.3), r).mul(irisR.mul(0.26))
  const p = d.xy.sub(vec2(vx, vy).div(vz).mul(depth))
  const look = p.mul(vec2(0.5, -0.5)).add(0.5)
  const color: N = texture(map, look)
  const shade: N = baked.x
  // a cornea is a ball of its own, 7.8 mm in radius, set into the bigger one
  const bulge = d.xy.mul(corneas)
  const dome = vec3(bulge, float(1).sub(dot(bulge, bulge)).max(0.05).sqrt())
  const lens = view(mix(d, dome, smoothstep(irisR.mul(1.22), irisR.mul(0.96), r)).normalize())
  const bowl = view(vec3(d.xy.negate().mul(1.2), d.z).normalize())
  const ao = smoothstep(0.12, 0.86, shade)
  // The white of an eye is not white, and the upper lid with its lashes keeps the top third of it in the shade.
  const lid = smoothstep(0.46, 0.04, rest.y), white = mix(vec3(0.66, 0.585, 0.54), vec3(1), iris)
  mat.colorNode = vec4(color.rgb.mul(white).mul(mix(vec3(0.42, 0.34, 0.32), vec3(1), lid)).mul(mix(vec3(0.55, 0.34, 0.28), vec3(1), ao)), 1)
  mat.normalNode = mix(normalViewGeometry, lens, iris.mul(0.999)).normalize()
  mat.roughnessNode = mix(float(0.22), float(0.06), iris)
  mat.specularIntensityNode = float(1)
  mat.aoNode = ao.mul(0.85).add(0.05)
  // The lids' own shadow is baked; a shadow map this close only draws a black bar. Look for shade in front of the face.
  mat.receivedShadowPositionNode = positionWorld.add(modelWorldMatrix.mul(vec4(turn(frame, vec3(0, 0.004, 0.035)), 0)).xyz)
  mat.light = new EyeLight({ cornea: lens, bowl, iris, ao: ao.mul(0.9).add(0.1) })
  return mat
}
