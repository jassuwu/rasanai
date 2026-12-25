import * as THREE from 'three/webgpu'
import {
  abs, acos, atan, cameraPosition, clamp, cos, dot, exp, float, floor, Fn, fract, fwidth, hash, length, max, mix, mrt, normalWorldGeometry, positionLocal, positionWorld,
  pow, reflect, refract, smoothstep, step, texture, uniform, vec2, vec3, vec4, velocity, velocityViewZ,
} from 'three/tsl'
import { bumps } from './noise'
import { BULGE, GLASS, HX, HY, PX, PY, THICK, sag } from './place'
import { LINES } from './tube'
import type { Tube } from './tube'

const TRIADS = 430

export interface Glass {
  mesh: THREE.Mesh
  u: {
    /** xy on the glass, z the gap in metres. */
    finger: any
    /** 0..1 how hard the air between skin and glass is trying. */
    shimmer: any
    flash: any
    /** 1 while the picture is new in every frame, so that old frames are not blended into it. */
    busy: any
    /** 0 while the tube is lit, 1 when there is nothing left to see but the glass itself. */
    dark: any
  }
}

/** The baked view of the room in some direction. It is stored dim and curved, like any 8-bit picture. */
const unroll = (view: THREE.Texture, d: any, level: any) => {
  const at = vec2(atan(d.z, d.x).div(Math.PI * 2).add(0.5), acos(clamp(d.y, -1, 1)).div(Math.PI))
  return pow((texture(view, at) as any).level(level).rgb, vec3(2.2)).mul(4)
}

/** The other side of the room, two metres and a half away. x, y of the middle of the window, then half its size. */
const PANE = [1.18, 0.62, 0.62, 0.74]
const PANE_Z = 2.6

/**
 * The window opposite, at the end of a ray that leaves the glass: dusk that has not quite gone, roofs, the street lamp,
 * two curtains. Worked out and not photographed, because a bulging glass shrinks the whole room and stretches one corner of it.
 */
const across = (Fn as any)(([p, d, soft]: any) => {
  const t = float(PANE_Z).sub(p.z).div(d.z.max(0.05))
  const q: any = p.xy.add(d.xy.mul(t)).sub(vec2(PANE[0], PANE[1])).div(vec2(PANE[2], PANE[3]))
  const e: any = fwidth(q).max(soft)
  const band = (v: any, half: any, w: any) => smoothstep(float(half).add(w), float(half).sub(w), abs(v))
  const open = band(q.x, 1, e.x).mul(band(q.y, 1, e.y))
  // one upright and two crossbars, the middle one where the sashes meet
  const bars = max(band(q.x, 0.045, e.x), max(band(q.y.sub(0.06), 0.05, e.y), max(band(q.y.sub(0.56), 0.026, e.y), band(q.y.add(0.46), 0.026, e.y))))
  const high = q.y.mul(0.5).add(0.5)
  const sky = mix(mix(vec3(0.27, 0.17, 0.1), vec3(0.085, 0.125, 0.17), smoothstep(0.16, 0.5, high)), vec3(0.026, 0.058, 0.115), smoothstep(0.4, 1, high))
  // roofs, and one chimney
  const ridge = abs(fract(q.x.mul(0.85).add(0.32)).sub(0.5)).mul(-0.62).add(-0.36).add(band(q.x.add(0.42), 0.055, 0.004).mul(0.16))
  const roofs = smoothstep(ridge.add(e.y), ridge.sub(e.y), q.y)
  const lampAt: any = q.sub(vec2(0.42, -0.1)).mul(vec2(PANE[2], PANE[3]))
  const far = dot(lampAt, lampAt)
  const lamp = vec3(1, 0.56, 0.2).mul(exp(far.mul(-1100)).mul(11).add(exp(far.mul(-46)).mul(1.1)).add(exp(far.mul(-6)).mul(0.26)))
  const view = mix(sky, vec3(0.008, 0.01, 0.014), roofs).add(lamp)
  // net over the lower sash, drawn a little to one side
  const net = band(q.x.add(0.3), 0.74, 0.02).mul(smoothstep(0.1, 0.02, q.y)).mul(cos(q.x.mul(46).add(cos(q.y.mul(5)).mul(0.8))).mul(0.14).add(0.34))
  const glazed = mix(view, vec3(0.3, 0.17, 0.075).mul(exp(far.mul(-1.6)).add(0.25)), net).mul(bars.mul(0.93).oneMinus())
  const cloth = band(q.x, 1.42, 0.05).mul(band(q.y, 1.14, 0.03)).mul(cos(q.x.mul(31)).mul(0.5).add(0.5)).mul(vec3(0.034, 0.018, 0.009))
  return mix(cloth, glazed, open)
})


const q2 = (s: any) => s.sub(0.5).mul(2)

/** The faceplate: 11 mm of tinted glass with light behind it, dust in front of it and a room reflected in it. */
export function glass(tube: Tube, dust: any, trail: any, charge: any, room: THREE.Texture | null, near: any, uTime: any): Glass {
  const nx = 56
  const ny = 42
  const g = new THREE.PlaneGeometry(HX * 2, HY * 2, nx, ny)
  const pos = g.attributes.position
  const nor = g.attributes.normal
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    pos.setZ(i, sag(x, y))
    const n = new THREE.Vector3(x / BULGE, y / BULGE, 1).normalize()
    nor.setXYZ(i, n.x, n.y, n.z)
  }
  g.computeBoundingSphere()

  const u = { finger: uniform(new THREE.Vector3(0, 0, 1)), shimmer: uniform(0), flash: uniform(0), busy: uniform(1), dark: uniform(0) }
  const m = new THREE.MeshStandardNodeMaterial()
  const at: any = positionLocal.xy
  const n = normalWorldGeometry
  const eye = positionWorld.sub(cameraPosition).normalize()
  const plate = at.div(vec2(HX * 2, -HY * 2)).add(0.5)

  // look through the glass: the picture is painted on the far side of it
  const bent: any = refract(eye, n, float(1 / 1.52))
  const deep = at.add(bent.xy.mul(float(THICK).div(bent.z.negate().max(0.2))))
  const s: any = deep.div(vec2(PX * 2, -PY * 2)).add(0.5)

  const field = dust.sample(plate)
  const held = charge.sample(plate)
  // The crumbs beside a track are lit from behind while it glows. You only find them when it has gone out.
  const heap = field.b.mul(smoothstep(0.62, 0.05, trail.sample(plate).a))

  const phosphor = Fn(() => {
    // three guns never quite land together, least of all in the corners
    const q: any = s.sub(0.5)
    const miss: any = q.mul(dot(q, q)).mul(0.011).add(vec2(0.0005, 0))
    const pic = tube.picture
    const c: any = vec3(pic.sample(s.add(miss)).r, pic.sample(s).g, pic.sample(s.sub(miss.mul(0.8))).b).toVar()

    const y = s.y.mul(LINES)
    const fy = fwidth(y)
    // no beam, no lines: with the set off there is only the mask, and light so slow and soft that you can see its grain
    const night = step(0.5, u.dark)
    const seeLines = smoothstep(0.75, 0.22, fy).mul(night.oneMinus())
    const bright = clamp(dot(c, vec3(0.3)).mul(0.5), 0, 1)
    const off = fract(y).sub(0.5)
    const narrow = mix(9, 4.2, bright)
    const beam = exp(off.mul(off).mul(narrow).negate()).mul(mix(1.42, 1.2, bright))
    c.mulAssign(mix(float(0.97), beam, seeLines.mul(0.9)))

    // slot mask: red, green and blue stripes behind a staggered steel grille
    const triads = mix(float(TRIADS), float(TRIADS * 0.5), night)
    const x = s.x.mul(triads)
    const fx = fwidth(x)
    const seeMask = smoothstep(0.42, 0.1, fx)
    const stripe = (k: number) => pow(cos(x.sub(k).mul(Math.PI * 2)).mul(0.5).add(0.5), 1.7).mul(2.25)
    const column = floor(x)
    const slot = fract(s.y.mul(triads.mul(0.75 * 0.62)).add(fract(column.mul(0.5))))
    const bridge = smoothstep(0.02, 0.12, slot).mul(smoothstep(0.98, 0.88, slot)).mul(1.12)
    c.mulAssign(mix(vec3(1), vec3(stripe(0.17), stripe(0.5), stripe(0.83)).mul(bridge), seeMask))

    // light trapped in the thickness of the glass
    const speck = bumps(at.mul(1300), 'g').mul(0.75).add(bumps(at.mul(520), 'r').mul(0.45)).add(1).max(0.15)
    c.mulAssign(mix(float(1), speck, night))
    // four looks half a cell apart, because one alone shows the cells
    const by = (x: number, y: number) => pic.sample(s.add(vec2(x / 45, y / 34))).level(4.4).rgb
    const spread: any = by(-0.6, -0.25).add(by(0.25, -0.6)).add(by(0.6, 0.25)).add(by(-0.25, 0.6)).mul(mix(0.0125, 0.29, night))
    c.addAssign(pic.sample(s).level(6.5).rgb.mul(0.035))
    const edge: any = abs(q).mul(2)
    const corner = pow(pow(edge.x, 14).add(pow(edge.y, 14)), 1 / 14)
    const frame = smoothstep(1.0, 0.985, corner)
    // what the phosphor remembers: a long, barely green glow, worn unevenly
    const memory = pic.sample(s).a.mul(tube.after).mul(0.8).add(tube.after.mul(0.2))
    const stain = bumps(s.mul(5)).mul(0.16).add(1)
    c.addAssign(vec3(0.1, 0.2, 0.17).mul(memory).mul(memory).mul(0.05).mul(stain))
    // what wanders about in the glass does not stop where the picture does
    return c.mul(frame).add(spread.mul(mix(frame, float(1), night))).mul(1.6).max(0)
  })()

  // dust you can count: a felt of fine grains with larger motes and lint in it
  const flecks = Fn(() => {
    const layer = (scale: number, salt: number, density: number) => {
      const p: any = at.mul(scale)
      const cell: any = floor(p)
      const key = cell.x.add(cell.y.mul(4099)).add(salt + 9e5)
      const centre = vec2(hash(key), hash(key.add(17031))).mul(0.6).add(0.2)
      const size = hash(key.add(7717)).mul(0.28).add(0.1)
      const soft = max(fwidth(p.x), 0.05)
      return (smoothstep as any)(size.add(soft), size.sub(soft), length(fract(p).sub(centre))).mul((hash(key.add(331)) as any).lessThan(field.r.mul(1.5).add(0.05).mul(density)).select(1, 0)).mul(hash(key.add(97)).mul(0.7).add(0.3))
    }
    return layer(2100, 11, 0.75).mul(0.55).add(layer(900, 23, 0.4).mul(0.9)).add(layer(330, 37, 0.13))
  })()
  const felt = field.r.mul(0.5).add(bumps(at.mul(210), 'g').mul(0.2).mul(field.r)).max(0)
  const grime: any = clamp(felt.mul(0.09).add(flecks.mul(0.14)).add(heap.mul(0.5)), 0, 1)

  const violet = Fn(() => {
    // corona between the skin and the glass: a breath of colour, finest where the gap is smallest
    const away: any = at.sub(u.finger.xy)
    const d = length(away)
    const gap = u.finger.z
    const wide = gap.mul(0.55).add(0.0035)
    const body = exp(d.div(wide).pow(2).negate())
    const boil = bumps(away.mul(520).add(vec2(uTime.mul(3.1), uTime.mul(-2.3))), 'b').add(bumps(away.mul(610).sub(vec2(uTime.mul(2.2), uTime.mul(3.7))), 'a')).mul(0.4).add(0.5)
    const ring = exp(d.sub(wide.mul(0.85)).div(wide.mul(0.3)).pow(2).negate())
    return vec3(0.44, 0.26, 1).mul(u.shimmer).mul(held.r.mul(0.7).add(0.3)).mul(body.mul(0.28).add(ring.mul(0.22))).mul(boil.mul(boil).mul(1.4).add(0.25))
      .add(vec3(0.75, 0.65, 1).mul(u.flash).mul(exp(d.div(0.0035).pow(2).negate()).mul(1.3).add(exp(d.div(0.014).pow(2).negate()).mul(0.1))))
  })()

  const ndv = clamp(dot(eye.negate(), n), 0, 1)
  const fresnel = float(0.043).add(float(0.957).mul(pow(ndv.oneMinus(), 5)))
  const haze = clamp(grime.mul(0.9).add(field.g.mul(0.35)), 0, 1)
  // a little rounder than it is: the eye expects an old screen to gather the whole room
  const round: any = vec3(n.x.mul(1.4), n.y.mul(1.4), n.z).normalize()
  const out: any = reflect(eye, round)
  const here: any = positionWorld.sub(vec3(GLASS.x, GLASS.y, GLASS.z))
  const from: any = here.add(vec3(0, GLASS.y, 0))
  // the front of the plate gives one window, the back of it a second, greener and a finger's width aside
  const behind: any = reflect(eye, vec3(n.x.mul(1.2), n.y.mul(1.2), n.z).normalize())
  const inner: any = from.add(vec3(bent.xy.mul(THICK * 2), 0))
  const dusty = smoothstep(0.12, 0.6, field.r)
  const panes = across(from, out, dusty.mul(0.03).add(field.g.mul(0.05)).add(0.003)).add(across(inner, behind, dusty.mul(0.04).add(0.012)).mul(vec3(0.62, 0.9, 0.72)).mul(0.35))
  const still = room ? unroll(room, out, haze.mul(5).add(0.6)).min(0.14).mul(1.1) : vec3(0)
  const mirror = still.add(panes.mul(10)).mul(u.dark.mul(0.85).add(0.15))
  // the dust stands in the window's own light, so it is a veil there and the track of a finger is a clear pane
  const lies: any = from.xy.add(out.xy.mul(float(PANE_Z).sub(from.z).div(out.z.max(0.05)))).sub(vec2(PANE[0], PANE[1]))
  const veil = vec3(0.012, 0.0125, 0.0125).mul(exp(dot(lies, lies).mul(-0.75))).mul(felt.mul(1.4).add(flecks.mul(0.35))).mul(1.2).mul(u.dark)
  const close = near ? near(n) : vec4(0)
  const seen = mix(mirror, close.rgb.mul(mix(float(1.6), float(9), u.dark)), close.a)
  // Grey phosphor behind a finger of green glass. The deeper you look into it the less comes back, so it is a bottle and not a board.
  const into = length(q2(s)).mul(1.25)
  const body = vec3(0.0072, 0.0112, 0.0094).mul(smoothstep(1.35, 0.15, into)).mul(s.y.mul(-0.5).add(1.2)).mul(1.8).mul(u.dark)

  m.colorNode = mix(vec3(0.011, 0.0185, 0.0155), vec3(0.4, 0.44, 0.43), grime)
  m.roughnessNode = float(0.92)
  m.emissiveNode = phosphor.mul(grime.mul(-0.55).add(1)).mul(fresnel.oneMinus()).add(seen.mul(fresnel).mul(dusty.mul(-0.4).add(1))).add(body).add(veil).add(violet)
  m.envMapIntensity = 0
  m.userData.isTube = true
  ;(m as any).mrtNode = mrt({ velocity: vec3(mix(velocity as any, vec2(3, 0), u.busy) as any, velocityViewZ) })

  const mesh = new THREE.Mesh(g, m)
  mesh.position.copy(GLASS)
  mesh.receiveShadow = true
  mesh.castShadow = true
  mesh.name = 'glass'
  void texture
  return { mesh, u }
}
