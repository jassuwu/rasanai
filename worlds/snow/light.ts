// One low sun, one big sky, and the air between. Everything in the world asks this module how much of each it gets.
import * as THREE from 'three/webgpu'
import {
  Fn, Loop, clamp, cos, dot, exp, float, fract, length, max, mix, positionWorld, pow, screenCoordinate, sin, smoothstep, step,
  texture, uniform, vec2, vec3, vec4,
} from './tsl.ts'
import { hdri } from '@core/assets'
import type { Stage } from '@core/stage'
import { FIELD, SUN_AZIMUTH } from './land.ts'

const tau = Math.PI * 2

export type Light = Awaited<ReturnType<typeof light>>

const MOON_R = 0.0105
const GOLD = new THREE.Color(4.25, 1.7, 0.43)
const moon = new THREE.Vector3(-0.16, 1, -0.3).normalize(), toward = new THREE.Vector3(Math.sin(SUN_AZIMUTH), 0, -Math.cos(SUN_AZIMUTH))
const sideways = toward.clone().addScaledVector(moon, -toward.dot(moon)).normalize(), across = new THREE.Vector3().crossVectors(moon, sideways)
const MOON = vec3(...moon.toArray()), MOON_A = vec3(...sideways.toArray()), MOON_B = vec3(...across.toArray())

/** The photograph has its own moon in it, burnt out and square. Ours is somewhere else, so the sky beside it is drawn across. */
function heal({ data, width }: { data: Uint16Array | Float32Array; width: number }) {
  for (let y = 128; y <= 133; y++) for (let x = 342; x <= 347; x++) {
    const from = (y * width + (x < 345 ? 341 : 348)) * 4, to = (y * width + x) * 4
    for (let k = 0; k < 4; k++) data[to + k] = data[from + k]
  }
}

export async function light(st: Stage) {
  const { scene, renderer } = st
  const sky = await hdri('kiara_1_dawn')
  sky.wrapS = THREE.RepeatWrapping
  heal(sky.image as any)
  sky.needsUpdate = true

  const u = {
    sun: uniform(new THREE.Vector3(0, 0.1, -1)),
    /** Irradiance over pi on a surface that faces the sun. */
    sunColor: uniform(new THREE.Color(4.2, 2.05, 1.15)),
    sky: uniform(0.36),
    haze: uniform(new THREE.Color(0.2, 0.235, 0.43)),
    glow: uniform(new THREE.Color(1.7, 0.8, 0.5)),
    air: uniform(0.0042),
    frame: uniform(0),
    /** Where the glitter is seen from. A little ahead of the eye: a head turns about the neck, not about the pupil. */
    glint: uniform(new THREE.Vector3()),
    lamp: uniform(new THREE.Vector3()),
    lampColor: uniform(new THREE.Color(1, 0.5, 0.2)),
    /** The middle of the fox, and whether there is one. */
    fox: uniform(new THREE.Vector4()), foxAlong: uniform(new THREE.Vector3(1, 0, 0)), foxHalf: uniform(new THREE.Vector3(0.4, 0.1, 0.2)),
  }

  // ---------- sky: a photographed dawn, turned so that its sun is ours, with its hills hidden

  const PHOTO_SUN = 0.626
  const tint = new THREE.Vector3(0.7, 0.98, 0.92)
  const fold = (d: any) => {
    const az = d.x.atan(d.z.negate()).div(tau) // 0 straight ahead, positive to the right
    const el = d.y.clamp(-1, 1).asin().div(Math.PI)
    return vec2(fract(az.sub(SUN_AZIMUTH / tau).add(PHOTO_SUN)), max(el, 0.052).add(0.5))
  }
  const photo = (d: any) => (texture(sky, fold(d)).level(0) as any).rgb.mul(tint)
  /** What the eye sees when it looks that way and nothing is there. */
  const skyNode = Fn(([d]: any) => {
    const c = photo(d).mul(u.sky).toVar()
    const toSun = dot(d, u.sun).max(0)
    const low = exp(d.y.max(0).mul(-9))
    c.assign(mix(c, u.haze.mul(1.15).mul(mix(vec3(1), vec3(1.35, 0.95, 0.85), pow(toSun, 3))), low.mul(0.55)))
    c.addAssign(u.glow.mul(pow(toSun, 40).mul(0.15).add(pow(toSun, 600).mul(1.7))))
    c.addAssign(u.glow.mul(smoothstep(0.99992, 0.99997, toSun)).mul(160))
    // The old moon, thin, high up, its lit side turned to where the sun will be.
    const a = dot(d, MOON_A).div(MOON_R), b = dot(d, MOON_B).div(MOON_R), r2 = a.mul(a).add(b.mul(b))
    const edge = smoothstep(1, 0.88, r2).mul(step(0.5, dot(d, MOON))), lit = smoothstep(-0.05, 0.1, a.sub(float(1).sub(b.mul(b)).max(0).sqrt().mul(0.62)))
    c.addAssign(vec3(1.0, 0.93, 0.82).mul(edge.mul(lit.mul(0.85).add(0.018))))
    return c
  })

  // Irradiance as a constant and a gradient, measured from the same photograph.
  const sh = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  {
    const { width: w, height: h, data } = sky.image as any
    const half = data instanceof Uint16Array, get = (i: number) => (half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i])
    const rows = h, step = 4
    let sum = 0
    for (let y = 0; y < rows / 2; y += step) {
      const el = (0.5 - (y + 0.5) / rows) * Math.PI
      const from = Math.min(y, Math.floor(rows * (0.5 - 0.052)))
      for (let x = 0; x < w; x += step) {
        const az = ((x + 0.5) / w - PHOTO_SUN) * tau + SUN_AZIMUTH
        const ce = Math.cos(el), d = [Math.sin(az) * ce, Math.sin(el), -Math.cos(az) * ce]
        const i = (from * w + x) * 4, dw = ce
        // The firs stand in the lowest ten degrees.
        const open = Math.min(1, Math.max(0.12, (el - 0.06) / 0.12))
        const c = [get(i) * tint.x, get(i + 1) * tint.y, get(i + 2) * tint.z].map((v) => Math.min(v, 14) * open)
        sum += dw
        for (let k = 0; k < 4; k++) { const b = k ? d[k - 1] : 1; sh[k].x += c[0] * b * dw; sh[k].y += c[1] * b * dw; sh[k].z += c[2] * b * dw }
      }
    }
    // Cosine-convolved, over the half sphere that was summed, in units of outgoing light from white.
    sh[0].multiplyScalar(0.5 / sum)
    for (let k = 1; k < 4; k++) sh[k].multiplyScalar(1 / sum)
  }
  const shU = sh.map((v) => uniform(v))
  const skyLight = (n: any) => (shU[0] as any).add((shU[1] as any).mul(n.x)).add((shU[2] as any).mul(n.y)).add((shU[3] as any).mul(n.z)).max(0).mul(u.sky)

  // ---------- shadows: the world as the sun sees it. At five degrees that is a wide, low picture, so it is sharp.

  const casters = new THREE.Scene()
  const movers = new THREE.Scene()
  const makeMap = (w: number, h: number) => {
    const depth = new THREE.DepthTexture(w, h, THREE.FloatType)
    depth.minFilter = depth.magFilter = THREE.NearestFilter
    const target = new THREE.RenderTarget(w, h, { depthTexture: depth, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RedFormat, type: THREE.UnsignedByteType })
    return { target, depth, camera: new THREE.OrthographicCamera(), matrix: uniform(new THREE.Matrix4()), range: uniform(1), size: uniform(new THREE.Vector2()) }
  }
  const far = makeMap(4096, 1280), near = makeMap(1024, 1024)
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1)
  const at = new THREE.Vector3()
  function aim(m: typeof far, centre: THREE.Vector3, w: number, up: number, down: number, deep: number) {
    const c = m.camera
    c.position.copy(centre).addScaledVector(u.sun.value, deep / 2)
    c.lookAt(centre)
    c.left = -w / 2; c.right = w / 2; c.top = up; c.bottom = -down; c.near = 0; c.far = deep
    c.coordinateSystem = renderer.coordinateSystem
    c.updateProjectionMatrix()
    c.updateMatrixWorld(true)
    m.matrix.value.copy(bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse)
    m.range.value = deep
    m.size.value.set(w, up + down)
  }
  function draw(m: typeof far, s: THREE.Scene) {
    const had = renderer.getRenderTarget()
    renderer.setRenderTarget(m.target)
    renderer.render(s, m.camera)
    renderer.setRenderTarget(had)
  }

  /** Interleaved gradient noise that walks with the frame, so the temporal pass can average it away. */
  const grainAt = () => fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy.add(u.frame.mul(5.588238)), vec2(0.06711056, 0.00583715)))))
  const disk = (i: any, n: number, turn: any) => { const r = i.add(0.5).div(n).sqrt(), a = i.mul(2.399963).add(turn); return vec2(cos(a), sin(a)).mul(r) }

  const farLit = Fn(([p, noise]: any) => {
    const q = (far.matrix as any).mul(vec4(p, 1)).xyz.toVar()
    const turn = noise.mul(tau)
    const inv = vec2(1).div(far.size)
    const gap = float(0).toVar(), hits = float(0).toVar()
    Loop(5, ({ i }: any) => {
      const z: any = (texture(far.depth, q.xy.add(disk(float(i), 5, turn).mul(0.42).mul(inv))) as any).level(0).r
      const d = q.z.sub(z).mul(far.range)
      const b = smoothstep(0.35, 0.6, d)
      gap.addAssign(d.mul(b)); hits.addAssign(b)
    })
    // half the sun's width, plus what frosty air adds
    const wide = clamp(gap.div(hits.max(0.01)).mul(0.0075), 0.03, 0.6)
    const lit = float(0).toVar()
    Loop(8, ({ i }: any) => {
      const z: any = (texture(far.depth, q.xy.add(disk(float(i), 8, turn.add(1.3)).mul(wide).mul(inv))) as any).level(0).r
      lit.addAssign(float(1).sub(smoothstep(0.35, 0.6, q.z.sub(z).mul(far.range))))
    })
    const outside = q.x.lessThan(0).or(q.x.greaterThan(1)).or(q.y.lessThan(0)).or(q.y.greaterThan(1)).or(q.z.greaterThan(1))
    return outside.select(float(1), lit.div(8))
  })
  const nearLit = Fn(([p, noise]: any) => {
    const q = (near.matrix as any).mul(vec4(p, 1)).xyz.toVar()
    const inv = vec2(1).div(near.size)
    const lit = float(0).toVar()
    const z0: any = (texture(near.depth, q.xy) as any).level(0).r
    const wide = clamp(q.z.sub(z0).mul(near.range).mul(0.006), 0.012, 0.12)
    Loop(6, ({ i }: any) => {
      const z: any = (texture(near.depth, q.xy.add(disk(float(i), 6, noise.mul(tau)).mul(wide).mul(inv))) as any).level(0).r
      lit.addAssign(float(1).sub(smoothstep(0.03, 0.06, q.z.sub(z).mul(near.range))))
    })
    const outside = q.x.lessThan(0.01).or(q.x.greaterThan(0.99)).or(q.y.lessThan(0.01)).or(q.y.greaterThan(0.99)).or(q.z.greaterThan(1)).or(q.z.lessThan(0))
    return outside.select(float(1), lit.div(6))
  })
  /** 0 in shadow, 1 in the sun. */
  const sunlit = (p: any) => { const n = grainAt().toVar(); return farLit(p, n).mul(nearLit(p, n)) }
  /** Four taps: enough for needles. */
  const sunlitSoft = Fn(([p]: any) => {
    const q = far.matrix.mul(vec4(p, 1)).xyz.toVar(), turn = grainAt().mul(tau), inv = vec2(1).div(far.size), lit = float(0).toVar()
    Loop(4, ({ i }: any) => {
      const z = texture(far.depth, q.xy.add(disk(float(i), 4, turn).mul(0.16).mul(inv))).level(0).r
      lit.addAssign(float(1).sub(smoothstep(0.3, 1.1, q.z.sub(z).mul(far.range))))
    })
    return lit.div(4)
  })
  /** One tap, for the air. */
  const sunlitFast = (p: any) => {
    const q = (far.matrix as any).mul(vec4(p, 1)).xyz
    const z: any = (texture(far.depth, q.xy) as any).level(0).r
    return float(1).sub(smoothstep(0.35, 0.9, q.z.sub(z).mul(far.range)))
  }

  /** The fox is too far off for the walker's shadow map and too quick for the field's, so its shadow is worked out. */
  const foxShade = Fn(([p]: any) => {
    const d = p.sub(u.fox.xyz), behind = dot(d, u.sun).negate().toVar()
    const off = d.add(u.sun.mul(behind)).toVar(), x = dot(off, u.foxAlong).toVar(), soft = behind.max(0).mul(0.008).add(0.025).toVar()
    const across = length(off.sub(u.foxAlong.mul(x)))
    const r = length(vec2(x.div(u.foxHalf.x), across.div(u.foxHalf.y))), w = soft.div(u.foxHalf.y)
    const trunk = float(1).sub(smoothstep(float(1).sub(w).max(0), w.add(1), r))
    const legs = float(1).sub(smoothstep(0.012, soft.add(0.03), x.abs().sub(u.foxHalf.z).abs())).mul(smoothstep(0.02, -0.06, off.y)).mul(smoothstep(-0.5, -0.4, off.y)).mul(0.75)
    return float(1).sub(trunk.max(legs).mul(step(0, behind)).mul(smoothstep(16, 6, behind)).mul(u.fox.w))
  })

  /** The sky it keeps off the snow it stands on. */
  const foxUnder = Fn(([p]: any) => float(1).sub(exp(dot(p.xz.sub(u.fox.xz), p.xz.sub(u.fox.xz)).mul(-9)).mul(u.fox.w).mul(0.42)))

  // ---------- air: everything far goes blue, and pink toward the sun

  const airNode = (p: any, eye: any) => {
    const v = p.sub(eye), d = length(v), dir = v.div(d.max(1e-4))
    const low = exp(p.y.max(-2).mul(-0.06))
    const amount = float(1).sub(exp(d.mul(u.air).mul(low.mul(0.8).add(0.35)).negate())).clamp(0, 0.96)
    const toSun = dot(dir, u.sun).max(0)
    const color = u.haze.mul(mix(vec3(0.92), vec3(1.4, 0.98, 0.86), pow(toSun, 3))).add(u.glow.mul(pow(toSun, 14).mul(0.085)))
    return vec4(color, amount)
  }

  // The same sun for every ordinary material.
  const sunLight = new THREE.DirectionalLight('#ffffff', 1)
  ;(sunLight as any).colorNode = u.sunColor.mul(Math.PI).mul(sunlit(positionWorld))
  scene.add(sunLight, sunLight.target)
  scene.environment = sky
  scene.environmentIntensity = 0.26
  scene.environmentRotation.set(0, 0, 0)

  let height = 0, stale = true
  /** `el` radians above the horizon. `gold` 0..1: the minutes in which it clears the wood and everything it touches takes its colour. */
  function setSun(el: number, gold = 0) {
    height = el; stale = true
    u.sun.value.set(Math.sin(SUN_AZIMUTH) * Math.cos(el), Math.sin(el), -Math.cos(SUN_AZIMUTH) * Math.cos(el))
    sunLight.position.copy(u.sun.value).multiplyScalar(100)
    // Lower is redder: more air in the way.
    const k = Math.min(1, Math.max(0, (el - 0.06) / 0.1))
    u.sunColor.value.setRGB(2.7 + 0.4 * k, 1.12 + 0.62 * k, 0.66 + 0.56 * k).lerp(GOLD, gold)
    u.glow.value.setRGB(1.7, 0.8, 0.5).multiplyScalar(1 + 0.25 * gold)
  }
  const fieldCentre = new THREE.Vector3(FIELD.x, 5, FIELD.z)
  st.tick(() => { u.frame.value = st.frame % 64 }, 98)
  return {
    u, sky, skyNode, skyLight, sunlit, sunlitSoft, sunlitFast, foxShade, foxUnder, airNode, grainAt, casters, movers, setSun, far, near,
    get sunHeight() { return height },
    /** The still world is redrawn when the sun has moved; the walker every frame. */
    shade(who: THREE.Vector3) {
      if (stale) { aim(far, fieldCentre, 190, 26, 15, 260); draw(far, casters); stale = false }
      aim(near, at.copy(who).setY(who.y + 0.9), 5, 1.7, 1.7, 90)
      draw(near, movers)
    },
    touch() { stale = true },
  }
}
