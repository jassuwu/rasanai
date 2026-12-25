// The eye behind the camera. Whatever is bright bleaches the spot of retina it falls on; the spot stays where it is when
// the head turns, dulls what lands there next, and glows by itself once the light is gone. And the whole room is printed
// on it: when the light goes, what you were looking at is still there for some seconds, in colours nobody lit it with.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import { clamp, damp, drift, smooth, spring } from '@core/feel'
import type { Buffers } from '@core/stage'

// The graph types cannot follow a shader this loose, so they are left out of it.
const { convertToTexture, dot, exp, Fn, If, max, mix, passTexture, screenUV, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } = TSL as any

const { Node, NodeUpdateType, RendererUtils } = THREE as any
const W = 480
const H = 300
const quad = new (THREE.QuadMesh as any)()
let saved: any

class Retina extends Node {
  static get type() { return 'Retina' }
  // rgb: how bleached. alpha: the grey picture of the room. Not called `a`: node.a is the alpha to three.
  front = new THREE.RenderTarget(W, H, { depthBuffer: false, type: THREE.HalfFloatType })
  back = new THREE.RenderTarget(W, H, { depthBuffer: false, type: THREE.HalfFloatType })
  old = texture(this.back.texture)
  out: any
  material: THREE.NodeMaterial | null = null
  picture: any
  uDt = uniform(1 / 60)
  uClear = uniform(1)
  /** How much of this frame goes into the print: where it is brighter than what is there, and where it is darker. A light that is
   *  going down leaves what it showed at its best. */
  uTake = uniform(0)
  uLose = uniform(0)
  /** What the light has to be multiplied by to look like a good flame. */
  uLevel = uniform(1)
  constructor(picture: any) {
    super('vec4')
    this.picture = picture
    this.out = (passTexture as any)(this, this.front.texture)
    this.updateBeforeType = NodeUpdateType.FRAME
  }
  updateBefore(frame: any) {
    if (!this.material) return
    const { renderer } = frame
    saved = RendererUtils.resetRendererState(renderer, saved)
    this.out.value = this.front.texture
    this.old.value = this.back.texture
    quad.material = this.material as any
    renderer.setRenderTarget(this.front)
    quad.render(renderer)
    const t = this.front; this.front = this.back; this.back = t
    RendererUtils.restoreRendererState(renderer, saved)
    this.uClear.value = 0
  }
  setup() {
    const m = (this.material ??= new THREE.NodeMaterial())
    m.name = 'retina'
    m.fragmentNode = Fn(() => {
      const was = this.old.sample(uv()).toConst()
      // soft disc of taps: light scatters inside the eye before it lands
      const px = vec2(1.5 / W, 1.5 / H)
      const seen = vec3(0).toVar()
      for (const [x, y] of [[0, 0], [1.4, 0.5], [-0.5, 1.4], [-1.4, -0.5], [0.5, -1.4]]) seen.addAssign(this.picture.sample(uv().add(px.mul(vec2(x, y)))).rgb.min(60))
      seen.divAssign(5)
      const strong = max(seen.sub(1.1), 0).mul(0.9)
      const rate = strong.div(strong.add(2.2)).mul(3.4)
      const now = was.rgb.add(was.rgb.oneMinus().mul(rate).mul(this.uDt)).sub(was.rgb.mul(this.uDt.mul(0.13)))
      const grey = dot(seen, vec3(0.30, 0.55, 0.15)).mul(this.uLevel).toConst()
      // it runs a little while it is being made, or every crystal would leave a cluster of dots
      const near = (x: number, y: number) => this.old.sample(uv().add(vec2(x / W, y / H))).w
      const run = near(1, 0.4).add(near(-0.4, 1)).add(near(-1, -0.4)).add(near(0.4, -1)).mul(0.25)
      const tone = grey.div(grey.add(0.13)).toConst()
      const k = tone.greaterThan(was.w).select(this.uTake, this.uLose).toConst()
      const print = mix(mix(was.w, run, k.mul(5).min(0.7)), tone, k)
      return vec4(now, print).clamp(0, 1).mul(this.uClear.oneMinus())
    })()
    return this.out
  }
}

/** Seconds from the light going until nothing of the print is left. */
const LASTS = 7.6

export function retina() {
  /** Seconds since the light went, or 0 while it burns. */
  const uSince = uniform(0)
  const uDark = uniform(0)
  const uVeil = uniform(0)
  /** 0 an open pupil .. 1 one that has just been hit: darker all over, and most of all at the edges. */
  const uShut = uniform(0)
  const uSpot = uniform(new THREE.Vector2(0.5, 0.5))
  /** The print: how strong all of it is, how much is outline and how much is filled in, and where it has slid to. */
  const uPrint = uniform(0), uFill = uniform(0), uRim = uniform(0), uSlip = uniform(new THREE.Vector2())
  /** Half the width of what is still there. The rest has gone, from the edges in. */
  const uHolds = uniform(1)
  let node: any = null
  const slipX = spring(0, 1.1, 0.35), slipY = spring(0, 1.1, 0.35)
  let since = 0
  let dark = false
  return {
    uSince, uDark, uVeil, uShut, uSpot,
    /** Every frame. `light` is how bright the room is, 1 for a good flame, 0 for none. `yaw` and `pitch` are how fast the eyes turn,
     *  radians a second, and `stir` 0..1 whether they have been moving. */
    step(dt: number, time: number, light: number, yaw: number, pitch: number, stir: number) {
      if (!node) return
      node.uDt.value = dt
      // a print is only as sharp as the eye was still
      const turning = Math.hypot(yaw, pitch), on = light > 0 && !dark
      node.uTake.value = on ? 1 - Math.exp((-dt * 7) / (1 + turning * 2.5)) : 0
      node.uLose.value = on ? 1 - Math.exp(-dt * (0.3 + 5 * smooth(turning, 0.03, 0.3))) : 0
      node.uLevel.value = 1 / clamp(light, 0.15, 1)
      since = dark ? since + dt : 0
      slipX.target = clamp(yaw * 0.05, -0.05, 0.05); slipY.target = clamp(pitch * 0.05, -0.05, 0.05)
      slipX.step(dt); slipY.step(dt)
      const loose = smooth(since, 0, 1.5)
      uSlip.value.set((slipX.value + drift(time * 0.31, 201) * 0.006) * loose, (slipY.value + drift(time * 0.27, 202) * 0.006) * loose)
      // a moment of nothing, then the outlines, then what is between them
      uPrint.value = dark && since < LASTS ? 0.52 * smooth(since, 0.06, 0.5) * Math.exp(-0.27 * Math.max(0, since - 0.8)) * (1 - smooth(since, LASTS - 2.4, LASTS)) * (0.85 + 0.35 * stir) : 0
      uFill.value = smooth(since, 0.25, 1.2)
      uRim.value = 1 - 0.55 * smooth(since, 0.8, 4)
      uHolds.value = damp(uHolds.value, dark ? 0.95 - 0.55 * smooth(since, 0.5, LASTS) : 0.95, 30, dt)
    },
    /** The last light went, or came back. */
    close(yes: boolean) { dark = yes; since = 0 },
    wipe() { if (node) node.uClear.value = 1 },
    see(color: any, _g: Buffers) {
      const picture = (convertToTexture as any)(color)
      node = new Retina(picture)
      const kept: any = node.out
      return Fn(() => {
        const b = kept.sample(screenUV).rgb.toVar()
        const c = picture.sample(screenUV).rgb.toVar()
        const worn = dot(b, vec3(0.45, 0.4, 0.15)).toConst()
        // brightness only: a warm flame that wore out red alone would leave teal stains on the furniture
        c.mulAssign(vec3(1).sub(worn.mul(0.22)))
        // the flash itself: a hard white point, and next to nothing over the rest, so that the room jumps out in full colour round it
        const off = screenUV.sub(uSpot).mul(vec2(1.6, 1))
        const far = dot(off, off).toConst()
        c.mulAssign(uShut.mul(far.mul(0.9).add(0.28).min(0.7)).oneMinus())
        const veil = exp(far.mul(-95)).mul(0.8).add(exp(far.mul(-15)).mul(0.055)).add(0.0025).mul(uVeil)
        c.addAssign(vec3(1.0, 0.70, 0.36).mul(veil))
        const t = uSince
        // the room on the eye: amber, then rose, then a cold blue. what was dim turns and goes first, and so does what was far out
        If(uPrint.greaterThan(0.0005), () => {
          const at = screenUV.add(uSlip).toConst()
          const k = kept.sample(at).w.toConst()
          const round = around(kept, at)
          const rim = k.sub(round).toConst()
          const out = screenUV.sub(0.5).mul(vec2(1.25, 1.1)).length().toConst()
          const age = t.mul(0.27).add(k.oneMinus().mul(0.42)).add(out.mul(0.75)).toConst()
          const tone = mix(mix(vec3(1, 0.62, 0.28), vec3(0.78, 0.26, 0.40), smoothstep(0.62, 1.3, age)), vec3(0.16, 0.22, 0.72), smoothstep(1.45, 2.2, age))
          const body = k.pow(1.4).mul(uFill).add(rim.max(0).mul(uRim).mul(1.7))
          c.addAssign(tone.mul(body).mul(uPrint).mul(smoothstep(uHolds, uHolds.mul(0.45), out)))
        })
        // what is left burning after the light: green-gold, then rose, then a cold violet, eaten from the edge inwards
        const gold = vec3(0.62, 0.9, 0.20)
        const rose = vec3(0.95, 0.20, 0.42)
        const cold = vec3(0.13, 0.17, 0.75)
        const edge = smoothstep(0.08, 0.95, worn)
        const age = t.mul(0.30).add(edge.oneMinus().mul(0.55))
        const hue = mix(mix(gold, rose, smoothstep(0.15, 0.95, age)), cold, smoothstep(1.0, 2.3, age))
        const left = edge.mul(exp(t.mul(-0.17))).mul(uDark)
        c.addAssign(hue.mul(left).mul(0.10))
        return vec4(max(c, 0), 1)
      })()
    },
  }
}

/** The print a little way round a point, for finding its outlines. */
function around(kept: any, at: any) {
  let sum: any = null
  for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.3, r = i % 2 ? 0.021 : 0.012, w = kept.sample(at.add(vec2(Math.cos(a) * r, Math.sin(a) * r * 1.6))).w; sum = sum ? sum.add(w) : w }
  return sum.mul(0.125)
}
