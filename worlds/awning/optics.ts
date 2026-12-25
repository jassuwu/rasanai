import { LAMPS, U } from './mood'
import { asin, cameraProjectionMatrix, cos, cross, dot, exp, float, Fn, max, mix, normalize, sin, smoothstep, sqrt, tan, vec2, vec3 } from './tsl'

/** Lamps seen through a bent path. A rope is a lens standing up: it hunts sideways for light and, with a low `hunt`, hardly cares about height. */
const lampsThrough = Fn(([p, ray, side, tight, hunt]: any) => {
  const sum = vec3(0).toVar()
  const up = normalize(cross(side, ray))
  for (let i = 0; i < LAMPS; i++) {
    if (i === 5) continue
    const l = U.lampP.element(i)
    const to = l.xyz.sub(p)
    const d2 = dot(to, to)
    const dir = to.div(sqrt(d2))
    const off = dir.sub(ray)
    const a = dot(off, side), b = dot(off, up)
    sum.addAssign(U.lampC.element(i).xyz.div(d2.add(1)).mul(exp(a.mul(a).mul(tight).negate())).mul(exp(b.abs().mul(hunt).negate())).mul(smoothstep(0, 0.3, dot(dir, ray))))
  }
  return sum
})
export { lampsThrough }

/**
 * A round body of water, bent in and bent out again. `nx`, `ny` say where on it you are looking, -1..1 from its middle;
 * `wide` is its half width in pixels. Gives the light it gathers and how far to move the picture behind it.
 *
 * `loose` is 1 for a drop on its own. A rope is a line and may carry a line of light from end to end, but on a drop that
 * reads as chrome. A drop is clear, a little dark round the top, and holds the brightest thing behind it upside down: one
 * small `spark` low in its belly.
 */
export function lens(o: { nx: any; ny: any; p: any; ray: any; across: any; along: any; wide: any; hunt: any; loose: any; spark: any }) {
  const len = sqrt(o.nx.mul(o.nx).add(o.ny.mul(o.ny))).clamp(0.001, 0.9)
  const dir = vec2(o.nx, o.ny).div(max(sqrt(o.nx.mul(o.nx).add(o.ny.mul(o.ny))), 0.001))
  const turn = asin(len).sub(asin(len.div(1.333))).mul(2)
  const out = o.across.mul(dir.x).add(o.along.mul(dir.y))
  const bent = normalize(o.ray.mul(cos(turn)).sub(out.mul(sin(turn))))
  // Toward the rim the view swings through more street than a pixel can hold, so the lamps are widened to match.
  const swing = float(1).div(sqrt(float(1).sub(len.mul(len)))).sub(float(0.75).div(sqrt(float(1).sub(len.mul(len).mul(0.5625))))).div(max(o.wide, 0.5))
  const tight = float(1).div(swing.mul(swing).mul(2.5).add(1 / 150))
  const gathered = lampsThrough(o.p, bent, o.across, tight, o.hunt).mul(sqrt(tight.div(150))).mul(0.62)
  // the lamp behind you leaves one thin line on the front
  const n = normalize(out.mul(len).sub(o.ray.mul(sqrt(float(1).sub(len.mul(len))))))
  const back = U.lampP.element(5).xyz.sub(o.p)
  const half = normalize(normalize(back).sub(o.ray))
  const front = U.lampC.element(5).xyz.div(dot(back, back)).mul(max(dot(n, half), 0).pow(90)).mul(1.4)
  const edge = float(1).sub(sqrt(float(1).sub(len.mul(len)))).pow(3)
  const sky = vec3(U.sky).mul(edge.mul(0.5).add(0.015))
  const low = vec2(o.nx.sub(0.12).mul(1.1), o.ny.add(0.5).mul(1.25)).length()
  const belly = o.spark.mul(smoothstep(0.42, 0.12, low).mul(1.5).add(smoothstep(0.1, -0.75, o.ny).mul(smoothstep(0.35, 0.85, len)).mul(0.4)))
  const right = dot(o.across, normalize(cross(o.ray, vec3(0, 1, 0)))).sign()
  const far = tan(turn.min(1.2))
  return {
    len, light: mix(gathered.add(front), gathered.mul(0.1).add(front.mul(0.4)).add(belly), o.loose).add(sky),
    shift: vec2(far.mul(dir.x).mul(cameraProjectionMatrix.element(0).x).mul(right).mul(-0.5), far.mul(dir.y).mul(cameraProjectionMatrix.element(1).y).mul(0.5)).clamp(-0.85, 0.85).mul(mix(1, 0.42, o.loose)),
    dim: float(1).sub(smoothstep(0.6, 1, len.div(0.9)).mul(mix(0.62, o.ny.mul(0.24).add(0.3), o.loose))),
  }
}
