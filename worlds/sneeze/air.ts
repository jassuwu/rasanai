import * as THREE from 'three/webgpu'
import { cos, dot, exp, float, length, max, sin, smoothstep, uniform, vec3 } from 'three/tsl'

/** The air of the room as one field, so that paper, dust and motes all agree about what just happened. */
export const air = {
  /** seconds since the big one, very large when there was none */
  since: uniform(1e4),
  from: uniform(new THREE.Vector3(-0.56, 1.1, -0.1)),
  dir: uniform(new THREE.Vector3(0.1, 0.12, -1).normalize()),
  power: uniform(0),
  /** leftover churning, decays over many seconds */
  churn: uniform(0),
  time: uniform(0),
  /** breath at the nose: + in, - out, metres per second at ten centimetres */
  breath: uniform(0),
  nose: uniform(new THREE.Vector3()),
}
export const FRONT = 17

export function wind(p: any) {
  const d = p.sub(air.from)
  const r = max(length(d), 0.05)
  const out = d.div(r)
  // A wall of air that runs down the room and drags everything behind it for a while.
  const behind = air.since.mul(FRONT).sub(r)
  const front = smoothstep(-0.4, 0.5, behind).mul(exp(behind.max(0).mul(-0.26)))
  const cone = max(dot(out, air.dir), 0).mul(0.72).add(0.28)
  const blast = out.mul(vec3(1, 0.7, 1)).add(vec3(0, 0.62, 0)).mul(front.mul(cone).mul(air.power).div(r.mul(0.085).add(1)))
  const t = air.time
  const a = p.mul(0.72), b = p.mul(1.9)
  const swirl = vec3(
    sin(a.z.add(t.mul(0.31))).add(cos(a.y.mul(1.3).sub(t.mul(0.23)))),
    sin(a.x.mul(1.1).sub(t.mul(0.27))).add(cos(a.z.mul(0.9).add(t.mul(0.19)))),
    sin(a.y.mul(1.2).add(t.mul(0.21))).add(cos(a.x.sub(t.mul(0.33)))),
  ).add(vec3(sin(b.y.add(t)), sin(b.z.sub(t.mul(1.2))), sin(b.x.add(t.mul(0.9)))).mul(0.45))
  // What goes down the room has to come back: up the far wall, along under the ceiling, down in front of whoever did it.
  const ry = p.y.sub(2.1), rz = p.z.add(2.9)
  const hold = exp(ry.mul(ry).mul(0.16).add(rz.mul(rz).mul(0.045)).add(p.x.mul(p.x).mul(0.05)).negate())
  const roll = vec3(0, rz.mul(-0.42), ry.mul(1.25)).mul(hold)
  // the lungs of one person, felt for about an arm's length
  const m = p.sub(air.nose)
  const rm = max(length(m), 0.07)
  const pull = m.div(rm).mul(air.breath.negate()).mul(float(0.011).div(rm.mul(rm)).min(1)).mul(smoothstep(0.9, 0.2, rm))
  return { blast, swirl: swirl.add(roll.mul(1.15)), pull, front }
}
