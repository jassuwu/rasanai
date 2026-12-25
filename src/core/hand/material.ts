import * as THREE from 'three/webgpu'
import {
  attribute, color, cross, dFdx, dFdy, dot, exp, float, hash, length, max, min, mix, mx_noise_float, normalViewGeometry, normalLocal, normalize, positionGeometry, positionLocal, positionView,
  positionViewDirection, smoothstep, texture, uniform, uv, vec2, vec3,
} from 'three/tsl'
import type { Asset } from './asset'
import { FleshModel, type Flesh } from './flesh'
import { loadMaps, type SkinMaps } from './maps'
import { occluders } from './occlude'
import type { Side, SkinTone, SkinUniforms } from './types'

type N = any
/** how much melanin each tone carries; everything else about its colour follows from that */
const MELANIN: Record<SkinTone, number> = { porcelain: 0.02, fair: 0.26, olive: 0.7, brown: 1.5, deep: 2.7 }
/** light left over after a trip through blood-filled dermis, linear */
const DERMIS = vec3(0.80, 0.485, 0.385)
/** The uppermost layer sends a little light straight back, however dark the skin below it. Without it deep tones turn to orange clay:
 *  brown came out 9 times redder than blue, measured skin of that depth is about 4. */
const VEIL = vec3(0.030, 0.028, 0.026)
const pigment = (c: N, m: N) => mix(VEIL, c, exp(vec3(0.70, 0.95, 1.35).mul(m).negate()))

/** turn height differences across the map into a slope vector on the surface, in view space */
function surface() {
  const at = uv(), nor = normalViewGeometry as N
  const px = dFdx(positionView), py = dFdy(positionView), ux = dFdx(at), uy = dFdy(at)
  const det = ux.x.mul(uy.y).sub(uy.x.mul(ux.y)), k = det.abs().max(1e-14).reciprocal().mul(det.sign())
  const pu = px.mul(uy.y).sub(py.mul(ux.y)).mul(k).toVar(), pv = py.mul(ux.x).sub(px.mul(uy.x)).mul(k).toVar()
  const area = dot(nor, cross(pu, pv)), ia = area.abs().max(1e-9).reciprocal().mul(area.sign())
  const gu = cross(pv, nor).mul(ia).toVar(), gv = cross(nor, pu).mul(ia).toVar()
  const footprint = max(length(px), length(py)).toVar()
  return { at, nor, footprint, slope: (du: N, dv: N) => gu.mul(du).add(gv.mul(dv)) }
}

function skinLook(maps: SkinMaps, u: SkinUniforms, melanin: N, open: N) {
  const wet = u.wetness as N, dust = u.dusting as N, flush = u.flush as N, goose = u.goosebumps as N
  const { at, nor, footprint, slope } = surface()
  const step = (t: THREE.Texture) => 1 / (t.image as any).width
  const tap = (t: THREE.Texture, w = 1) => { const s = step(t) * w; return [texture(t, at), texture(t, at.add(vec2(s, 0))), texture(t, at.add(vec2(0, s))), 1 / s] as [N, N, N, number] }
  const [m0, mu, mv, mk] = tap(maps.micro), [r0, ru, rv, rk] = tap(maps.relief), [t0, tu, tv, tk] = tap(maps.tone, 3), [w0, wu, wv, wk] = tap(maps.wear)
  const cav = (texture(maps.cavity, at) as N).r.sub(0.5).mul(2).toVar() // -1 deep .. 1 proud
  const flesh = attribute('flesh', 'vec2') as N, depth = flesh.x.mul(0.03), bend = flesh.y.sub(0.5).mul(500).abs()
  const ridge = w0.b, oil = w0.r

  const micro = float(160e-6 * mk).mul(float(1).sub(wet.mul(0.45))), relief = float(0.7e-3 * rk), vein = float(0.34e-3 * tk), bump = goose.mul(0.27e-3 * wk)
  const gRelief = slope(ru.r.sub(r0.r).mul(relief).add(tu.b.sub(t0.b).mul(vein)), rv.r.sub(r0.r).mul(relief).add(tv.b.sub(t0.b).mul(vein)))
  const gFine = slope(mu.r.sub(m0.r).mul(micro).add(wu.g.sub(w0.g).mul(bump)), mv.r.sub(m0.r).mul(micro).add(wv.g.sub(w0.g).mul(bump)))
  const fold = normalize(nor.sub(gRelief)).toVar(), fine = normalize(nor.sub(gRelief).sub(gFine)).toVar()

  const blood = t0.g.mul(2.5).max(0.95).add(flush.mul(t0.g.mul(2.5).sub(0.55).max(0.12)).mul(0.9)), mel = t0.r.mul(2)
  const vessel = t0.b.mul(0.5)
  // skin is never one colour: patches of a few millimetres and of a centimetre, all that is left to see from an arm's length
  const small = (mx_noise_float((positionGeometry as N).mul(420)) as N).toVar(), large = (mx_noise_float((positionGeometry as N).mul(75)) as N).toVar()
  let skin: N = pigment(DERMIS.mul(exp(vec3(0.09, 0.42, 0.33).mul(blood.sub(1).add(large.mul(0.17)).add(small.mul(0.12))).negate())), mel.mul(melanin).mul(large.mul(0.056).add(small.mul(0.07)).add(1)))
  skin = skin.mul(mix(vec3(1), vec3(0.83, 0.96, 1.0), vessel))
  // light bounces around inside a groove and comes out deeper and redder
  skin = skin.pow(vec3(1).add(vec3(0.10, 0.17, 0.2).mul(cav.negate().max(0)))).mul(float(1).add(cav.max(0).mul(0.05)))
  skin = mix(skin, skin.mul(vec3(0.86, 0.82, 0.8)), wet)

  // powder: a thin haze first, then it builds up in drifts on whatever stands proud and last of all in the creases
  const drift = cav.mul(0.3).add(m0.r.sub(0.5).mul(0.55)).add(small.mul(0.12)).add(large.mul(0.17))
  const cover = max(smoothstep(-0.17, 0.2, drift.add(dust.mul(1.15)).sub(0.62)).mul(smoothstep(0, 0.12, dust)), dust.mul(cav.mul(0.25).add(0.45)).clamp()).clamp().toVar()
  const albedo = mix(skin, u.dustColor as N, cover.mul(0.93)).toVar()
  const lost = smoothstep(0.00012, 0.0005, footprint)
  const rough = mix(float(0.54).sub(oil.sub(0.5).mul(0.22)).add(lost.mul(0.2)), 0.92, cover).clamp(0.2, 1).toVar()
  const shine = smoothstep(-1.0, 0.1, cav).mul(oil.mul(0.62).add(0.5)).mul(float(1).sub(cover.mul(0.85))).toVar()
  const film = wet.mul(float(1).sub(cover)).mul(1.5)
  const f: Flesh = {
    albedo, form: nor, fold, fine, bend, depth,
    sigma: vec3(190, 950, 1900).mul(melanin.mul(0.22).add(1)), scatter: float(1).sub(cover.mul(0.9)), glow: (u.glow as N).mul(float(1).sub(cover.mul(0.7))),
    rough, sheen: oil.mul(1.1).add(0.2), shine, film, fuzz: float(0.05).mul(float(1).sub(ridge)).mul(float(1).sub(wet)),
  }
  const ao = open.mul(smoothstep(-1.5, 0.15, cav).mul(0.35).add(0.65))
  return { f, ao, albedo, fine, rough: mix(rough, 0.2, film.mul(0.6).clamp()), shine }
}

function nailLook(u: SkinUniforms, melanin: N, open: N) {
  const { at, nor, slope } = surface(), x = at.x, y = at.y, flesh = attribute('flesh', 'vec2') as N, who = flesh.x.mul(4).round()
  const across = x.sub(0.5).mul(2).abs().toVar(), n1 = mx_noise_float(vec3(x.mul(26), y.mul(0.8), who.mul(7))) as N, n2 = mx_noise_float(vec3(x.mul(7), y.mul(2.2), who.mul(3))) as N
  const ridges = (o: N) => (mx_noise_float(vec3(x.add(o).mul(30), y.mul(0.7), who.mul(5))) as N).mul(7e-6)
  const du = ridges(float(0.004)).sub(ridges(float(0))).mul(250)
  const fine = normalize(nor.sub(slope(du, float(0)))).toVar()
  const moon = smoothstep(0.03, -0.03, y.sub(float(0.21).sub(across.mul(across).mul(0.17))).add(n2.mul(0.01))).mul(mix(0.9, 0.35, who.div(4)))
  const tip = smoothstep(-0.02, 0.02, y.sub(float(0.945).add(across.mul(across).mul(0.03))).add(n2.mul(0.008)))
  const band = smoothstep(0.045, 0, y.sub(0.925).sub(across.mul(across).mul(0.03)).abs())
  const tint = exp(vec3(0.60, 0.86, 1.08).mul(melanin.min(1.6).add(melanin.sub(1.6).max(0).mul(0.45))).mul(0.6).negate())
  const bed = DERMIS.mul(vec3(1.0, 0.84, 0.82)).mul(tint).mul(float(1).add(n2.mul(0.05)).add(n1.mul(0.03)))
  const pale = vec3(0.80, 0.62, 0.53).mul(tint)
  let c: N = mix(bed, pale, moon.mul(0.55))
  c = mix(c, bed.mul(vec3(0.86, 0.66, 0.64)), band.mul(0.35))
  c = mix(c, vec3(0.62, 0.47, 0.35).mul(tint.mul(0.75).add(0.25)), tip.mul(0.62))
  const rimmed = min(smoothstep(0, 0.10, y), smoothstep(1, 0.86, across))
  c = c.mul(mix(vec3(0.62, 0.46, 0.42), vec3(1), rimmed)).toVar()
  const rough = float(0.31).add(n2.mul(0.05)).sub((u.wetness as N).mul(0.12)).toVar()
  const f: Flesh = {
    albedo: c, form: nor, fold: nor, fine, bend: float(60), depth: float(0.006), sigma: vec3(260, 900, 1500), scatter: float(0.7), glow: (u.glow as N).mul(0.5),
    rough, sheen: float(1.2), shine: float(1.0).mul(rimmed.mul(0.6).add(0.4)), film: u.wetness as N, fuzz: float(0),
  }
  return { f, ao: open.mul(rimmed.mul(0.4).add(0.6)), albedo: c, fine, rough: rough.sub(0.04), shine: float(1.0) }
}

function dress(m: THREE.MeshPhysicalNodeMaterial, l: { f: Flesh; ao: N; albedo: N; fine: N; rough: N; shine: N }) {
  m.colorNode = l.albedo; m.normalNode = l.fine; m.roughnessNode = l.rough; m.aoNode = l.ao; m.specularIntensityNode = l.shine.mul(0.72); m.ior = 1.47
  m.shadowSide = THREE.FrontSide
  // the pcf lookup starts a little off the skin, or the pores shadow themselves
  ;(m as any).setupLightingModel = () => new FleshModel(() => l.f)
  return m
}

export async function skinMaterials(tone: SkinTone, _side: Side, asset: Asset) {
  const maps = await loadMaps()
  const uniforms: SkinUniforms = {
    wetness: uniform(0), dusting: uniform(0), dustColor: uniform(new THREE.Color('#efeae0')),
    goosebumps: uniform(0), hair: uniform(0), flush: uniform(0), glow: uniform(0.5),
  }
  const melanin = uniform(MELANIN[tone]) as N, near = occluders(asset)
  const skin = dress(new THREE.MeshPhysicalNodeMaterial(), skinLook(maps, uniforms, melanin, near.amount))
  const nails = dress(new THREE.MeshPhysicalNodeMaterial(), nailLook(uniforms, melanin, near.amount))
  skin.name = 'skin'; nails.name = 'nails'
  // under a sleeve the arm draws in a little, so no bend of the wrist can push it through the cloth
  const covered = uniform(9) as N, under = smoothstep(covered.sub(0.005), covered.add(0.007), (positionGeometry as N).z)
  skin.positionNode = (positionLocal as N).sub((normalLocal as N).mul(under.mul(0.0055)))
  return { skin, nails, materials: [skin, nails], uniforms, covered, occlude: near.update, lend: near.lend, dispose() { skin.dispose(); nails.dispose() } }
}
