// How light behaves in skin: diffusion that softens and reddens the terminator, light that crosses thin parts,
// and two layers of shine. Works with any three light; lights with shadows also get measured thickness.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import { Fn, Loop, abs, cameraViewMatrix, dot, exp, float, interleavedGradientNoise, int, ivec2, lightShadowMatrix, max, mix, normalize,
  positionViewDirection, positionWorld, reference, renderGroup, screenCoordinate, smoothstep, sqrt, texture, vec2, vec3, vec4, select,
} from 'three/tsl'

type N = any
const GGX = TSL.BRDF_GGX as N
export interface Flesh {
  /** linear albedo */
  albedo: N
  /** view-space normals: bare form, form with folds, and everything */
  form: N
  fold: N
  fine: N
  /** 1 / metres */
  bend: N
  /** metres of tissue behind the surface at rest */
  depth: N
  /** absorption per metre, rgb */
  sigma: N
  scatter: N
  glow: N
  rough: N
  sheen: N
  shine: N
  /** water film */
  film: N
  fuzz: N
}

const TAPS = 20
const golden = 2.39996323

/** mean of exp(-sigma * d) over a small disc in the light's shadow map, d being flesh between here and the light */
const through = (light: any, shadow: any, depthTexture: any, L: N, n: N, sigma: N, radius: N) => Fn(() => {
  const cam = shadow.camera, near = reference('near', 'float', cam).setGroup(renderGroup), far = reference('far', 'float', cam).setGroup(renderGroup)
  const size = reference('mapSize', 'vec2', shadow).setGroup(renderGroup), x = dot(n, L)
  const P = positionWorld.add(n.mul(0.0004)).toVar(), M = lightShadowMatrix(light) as N
  const q = M.mul(vec4(P, 1)).toVar(), c = q.xyz.div(q.w).toVar()
  // how far one metre moves in shadow space, measured rather than assumed so spot lights work too
  const side = normalize(L.cross(abs(L.y).greaterThan(0.9).select(vec3(1, 0, 0), vec3(0, 1, 0)))), e = M.mul(vec4(P.add(side.mul(0.01)), 1)).toVar()
  const perMetre = e.xy.div(e.w).sub(c.xy).length().mul(100)
  const metres = (z: N) => cam.isPerspectiveCamera ? near.mul(far).div(far.sub(z.mul(far.sub(near)))) : near.add(z.mul(far.sub(near)))
  const here = metres(c.z).toVar(), spin = interleavedGradientNoise(screenCoordinate.xy).mul(0.55)
  const lean = sqrt(float(1).sub(x.mul(x)).max(0)).div(abs(x).max(0.25)).min(2.5)
  const sum = vec3(0).toVar()
  Loop(TAPS, ({ i }: N) => {
    const f = float(i).add(0.5).div(TAPS), r = sqrt(f).mul(radius), a = float(i).mul(golden).add(spin)
    const uv = c.xy.add(vec2(a.cos(), a.sin()).mul(r).mul(perMetre))
    const z = texture(depthTexture).load(ivec2(vec2(uv.x, float(1).sub(uv.y)).mul(size))).x
    const d = here.sub(metres(z)).sub(r.mul(lean)).sub(0.0007).max(0)
    sum.addAssign(exp(sigma.mul(d).negate()))
  })
  const inside = c.x.greaterThan(0).and(c.x.lessThan(1)).and(c.y.greaterThan(0)).and(c.y.lessThan(1)).and(c.z.lessThan(1))
  return select(inside, sum.div(TAPS), vec3(1))
})()

export class FleshModel extends (THREE as any).PhysicalLightingModel {
  constructor(public f: () => Flesh) { super() }

  direct({ lightDirection, lightColor, lightNode, reflectedLight }: any, builder: any) {
    const f = this.f(), L = lightDirection, V = positionViewDirection
    const map = builder.renderer, plain = !!lightNode?.shadowNode && !map.reversedDepthBuffer && !map.logarithmicDepthBuffer && lightNode.light?.shadow?.camera && !lightNode.light.isPointLight
    let bare = lightColor, sharp: N = float(1), T: N = null
    if (lightNode?.shadowNode && lightNode.baseColorNode) {
      const kept = lightNode.colorNode
      lightNode.colorNode = lightNode.baseColorNode; bare = lightNode.setupDirect(builder).lightColor; lightNode.colorNode = kept
      sharp = float(lightNode.shadowNode).toVar()
    }
    const Lw = (cameraViewMatrix as N).transpose().mul(vec4(L, 0)).xyz.normalize().toVar(), Nw = (cameraViewMatrix as N).transpose().mul(vec4(f.form, 0)).xyz.normalize().toVar()
    const x0 = dot(f.form, L).toVar()
    if (plain) T = Fn(() => {
      const sn = lightNode.shadowNode
      if (!sn.shadowMap) { sn.setupShadowPosition(builder); sn._node ??= sn.setupShadow(builder) }
      return through(lightNode.light, lightNode.light.shadow, sn.shadowMap.depthTexture, Lw, Nw, f.sigma, float(0.0022).mul(f.scatter))
    })().toVar()
    else T = mix(vec3(1), exp(f.sigma.mul(f.depth).mul(-1.1)), smoothstep(0.2, -0.35, x0)).mul(1).toVar()

    // red light wanders furthest, so it sees the bluntest version of the surface
    const seen = (k: number) => dot(normalize(mix(f.form, f.fine, f.scatter.mul(k).oneMinus()) as N), L) as N
    const at = vec3(seen(0.72), seen(0.34), seen(0.12)).toVar()
    const s = vec3(0.0030, 0.0012, 0.0006).mul(f.bend.clamp(20, 260)).mul(f.scatter).clamp(0, 0.62)
    const wrap = at.add(sqrt(at.mul(at).add(s.mul(s).mul(0.64)))).mul(0.5)
    // In the rim of a soft shadow the thickness map already says covered. Light that arrives past the edge still arrives, or red alone goes missing and skin turns grey.
    const shade = mix(vec3(sharp), max(T, vec3(sharp)), vec3(0.92, 0.6, 0.35).mul(f.scatter))
    // fingers and webs let light out the far side; the body of the hand mostly keeps it
    const across = T.pow(vec3(0.5, 0.8, 1)).mul(smoothstep(0.15, -0.5, x0)).mul(f.glow).mul(mix(0.95, 0.22, smoothstep(0.008, 0.017, f.depth)))
    const irr = wrap.mul(shade).add(across)
    reflectedLight.directDiffuse.addAssign((bare as N).mul(irr).mul(f.albedo).mul(1 / Math.PI))

    const NL = dot(f.fine, L).clamp(), lit = NL.mul(sharp).mul(bare)
    const broad = GGX({ lightDirection: L, f0: vec3(0.028), f90: float(1), roughness: f.rough, normalView: f.fine })
    const oily = GGX({ lightDirection: L, f0: vec3(0.028), f90: float(1), roughness: f.rough.mul(0.56), normalView: normalize(mix(f.fold, f.fine, 0.75) as N) })
    reflectedLight.directSpecular.addAssign(lit.mul(broad.mul(0.72).add(oily.mul(0.28).mul(f.sheen))).mul(f.shine))
    const wetN = normalize(mix(f.fold, f.fine, 0.3) as N) as N
    const coat = GGX({ lightDirection: L, f0: vec3(0.022), f90: float(1), roughness: float(0.13), normalView: wetN })
    reflectedLight.directSpecular.addAssign((bare as N).mul(sharp).mul(dot(wetN, L).clamp()).mul(coat).mul(f.film))
    // down too fine to see, catching light at the silhouette
    const rim = float(1).sub(dot(f.form, V).clamp()).pow(3.5)
    reflectedLight.directDiffuse.addAssign((bare as N).mul(rim).mul(f.fuzz).mul(x0.mul(0.6).add(0.4).clamp()).mul(mix(T, vec3(sharp), 0.3)))
  }
}
