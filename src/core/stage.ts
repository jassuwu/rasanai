import * as THREE from 'three/webgpu'
import {
  builtinIndirectDiffuseContext, builtinIndirectSpecularContext, dot, float, fract, max, metalness, mix, mrt, normalView,
  packNormalToOctahedral, pass, pow, roughness, rtt, sample, screenCoordinate, screenUV, sin, smoothstep, toneMapping,
  uniform, unpackOctahedralToNormal, vec2, vec3, vec4, velocity, velocityViewZ, workingToColorSpace,
} from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js'
import { recurrentDenoise } from 'three/addons/tsl/display/RecurrentDenoiseNode.js'
import { reprojectedBeauty } from 'three/addons/tsl/display/ReprojectedBeautyNode.js'
import { ssgi } from 'three/addons/tsl/display/SSGINode.js'
import { ssr } from 'three/addons/tsl/display/SSRNode.js'
import './motion.ts'
import { file } from './files.ts'
import { unpacked } from './picture.ts'
import { upscale } from './upscale'
import { temporalReproject } from 'three/addons/tsl/display/TemporalReprojectNode.js'
import { damp } from './feel.ts'

/** Everything about the picture that a scene may animate while it runs. */
export interface Look {
  exposure: number
  contrast: number
  saturation: number
  /** -1 cold .. 1 warm, applied after tone mapping. */
  warmth: number
  /** Multiplied into the darks and the lights, sRGB hex. Neutral is '#808080'. */
  shadows: string
  highlights: string
  /** Lifts the black point, like faded film. 0.02 is already a lot. */
  lift: number
  vignette: number
  grain: number
  bloom: number
  bloomRadius: number
  bloomThreshold: number
  /** Metres. Only with `dof: true`. */
  focus: number
  /** Metres either side of the focus that stay sharp-ish. */
  focusRange: number
  bokeh: number
  /** 1 is black. */
  fade: number
}

export interface StageOptions {
  slug: string
  fov?: number
  near?: number
  far?: number
  look?: Partial<Look>
  /** Screen-space bounce light. Keep it on for anything indoors; it is most of the realism. */
  gi?: false | { intensity?: number; radius?: number; thickness?: number; ao?: number }
  /** Rough, denoised reflections. For wet streets, lacquer, tiles, glass counters. */
  reflections?: false | { distance?: number; thickness?: number; intensity?: number }
  dof?: boolean
  shadows?: 'soft' | 'vsm' | false
  /** A pass of your own on the HDR picture, before bloom and tone mapping. */
  hdr?: (color: any, g: Buffers) => any
  /** A pass of your own on the finished picture: eyelids, breath on glass, water on the lens. */
  screen?: (color: any, g: Buffers) => any
  /** Multiplies the internal resolution. Lower it for fill-heavy scenes. */
  scale?: number
}

export interface Buffers {
  depth: any
  normal: any
  velocity: any
  viewZ: any
  time: any
}

type Tick = (dt: number, t: number) => void

export interface Stage {
  slug: string
  renderer: THREE.WebGPURenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  canvas: HTMLCanvasElement
  /** Seconds of scene time. The only clock you may use. */
  readonly time: number
  readonly dt: number
  readonly frame: number
  readonly webgpu: boolean
  /** Scene time for shaders. Use this instead of TSL's own `time`. */
  uTime: any
  /** Runs every frame before drawing. Returns an unsubscribe. */
  tick(f: Tick, order?: number): () => void
  look(to: Partial<Look>, seconds?: number): void
  /** 0..1, how much the pointer may turn the head. The title holds it low, because the pointer rests on its button in the
   *  corner, and lets go once the pointer moves inside. `head()` uses it. A camera of your own should too. */
  steer: number
  readonly grade: Readonly<Look>
  /**
   * For a world that has to draw something of its own before `ready()`: a photograph of the room for its reflections, a
   * baked light. `await st.before(draw)` waits for the pictures and compiles what `draw` needs side by side, then draws.
   * Without it those shaders compile one after another, and everything else queues up behind them on a first visit.
   */
  before(draw: () => void): Promise<void>
  /** Compiles everything, warms the pipelines up and starts the loop behind a black screen. */
  ready(): Promise<void>
  resize(f: (w: number, h: number) => void): () => void
  gi: any
  dispose(): void
}

const DEFAULT_LOOK: Look = {
  exposure: 1, contrast: 1.12, saturation: 1.08, warmth: 0, shadows: '#808080', highlights: '#808080', lift: 0,
  vignette: 0.28, grain: 0.035, bloom: 0.22, bloomRadius: 0.7, bloomThreshold: 0.9,
  focus: 2, focusRange: 1.5, bokeh: 1, fade: 1,
}

/** `out` is what reaches the screen, `draw` is what is really shaded; temporal upscaling rebuilds the difference. */
const TIERS = [
  { out: 5.2e6, draw: 2.4e6, gi: 10, slices: 2 },
  { out: 4.2e6, draw: 1.6e6, gi: 8, slices: 1 },
  { out: 3.4e6, draw: 1.15e6, gi: 8, slices: 1 },
  { out: 2.6e6, draw: 0.8e6, gi: 6, slices: 1 },
  { out: 1.8e6, draw: 0.55e6, gi: 5, slices: 1 },
]

const query = new URLSearchParams(location.search)
/** Headless verification runs on simulated time, so a slow machine still sees every frame. */
export const fixedClock = query.get('clock') === 'fixed'
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
export const coarse = matchMedia('(pointer: coarse)').matches

/** True while the browser holds this page ready and nobody is in it yet. The front page (src/hub/page.ts) asks for that, and waits to hear that it happens. */
const ahead = () => (document as any).prerendering === true
if (ahead()) try { localStorage.setItem('door', 'opening') } catch {}

/** Everything here is written for WebGPU, and half of it would come out black without it. So it says so, over the picture. */
function sorry(slug: string): Promise<never> {
  document.body.innerHTML = `<div style="position:fixed;inset:0;background:linear-gradient(#0009,#000c),url(${file(`/worlds/${slug}/poster.jpg`)}) center/cover"></div>
    <p style="position:fixed;inset:0;margin:0;display:grid;place-content:center;gap:1em;text-align:center;padding:24px;color:#f3efe6;font:19px/1.5 system-ui">this needs webgpu, and this browser doesn't have it.<br>a recent chrome, edge or safari does.<a style="color:inherit;text-underline-offset:.2em" href="/#${slug}">back to all of them</a></p>`
  // Coming from the front page, its picture lies over this one until the page says it is ready, see title.css.
  document.documentElement.classList.add('ready')
  return new Promise(() => {})
}

export async function stage(o: StageOptions): Promise<Stage> {
  const canvas = document.createElement('canvas')
  canvas.className = 'stage'
  document.body.prepend(canvas)

  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  const webgpu = await renderer.init().then(() => (renderer.backend as any).isWebGPUBackend === true, () => false)
  if (!webgpu && !query.has('webgl')) return sorry(o.slug)
  // While a world starts, things are set up more than once, and three throws the shaders of the first time away only to
  // make the very same ones again, one by one, in the first frame anybody sees. So they are kept until it has settled.
  const shaders = (renderer as any)._pipelines
  shaders._releasePipeline = shaders._releaseProgram = () => {}
  renderer.toneMapping = THREE.NoToneMapping
  if (o.shadows !== false) {
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = o.shadows === 'vsm' ? THREE.VSMShadowMap : THREE.PCFShadowMap
  }

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0)
  const camera = new THREE.PerspectiveCamera(o.fov ?? 42, 1, o.near ?? 0.02, o.far ?? 80)
  camera.position.set(0, 1.5, 3)

  // --- picture controls, all uniforms so that nothing recompiles while the scene runs
  const grade: Look = { ...DEFAULT_LOOK, ...o.look, fade: 1 }
  const u = {
    exposure: uniform(1), contrast: uniform(1), saturation: uniform(1), warmth: uniform(0),
    shadows: uniform(new THREE.Color()), highlights: uniform(new THREE.Color()), lift: uniform(0),
    vignette: uniform(0), grain: uniform(0), fade: uniform(1), aspect: uniform(1), frame: uniform(0),
    focus: uniform(2), focusRange: uniform(1), bokeh: uniform(1),
    bloom: uniform(0), bloomRadius: uniform(0), bloomThreshold: uniform(0),
  }
  const uTime = uniform(0)

  // --- pre-pass -> gi -> reflections -> beauty -> temporal upscale -> lens -> film
  const pre = pass(scene, camera)
  pre.transparent = false
  pre.setMRT(mrt({
    output: packNormalToOctahedral(normalView),
    metalrough: vec2(metalness, roughness),
    velocity: vec3(velocity, velocityViewZ),
  }))
  const normalTex = pre.getTexture('output')
  normalTex.format = THREE.RGFormat
  normalTex.minFilter = normalTex.magFilter = THREE.NearestFilter
  const mrTex = pre.getTexture('metalrough')
  mrTex.type = THREE.UnsignedByteType
  mrTex.format = THREE.RGFormat
  pre.getTexture('velocity').format = THREE.RGBAFormat

  const packed = pre.getTextureNode()
  const decode = (v: any) => unpackOctahedralToNormal(v.rg)
  const normal = sample((at: any) => decode(packed.sample(at)))
  const depth = pre.getTextureNode('depth')
  const vel = pre.getTextureNode('velocity')
  const mr = pre.getTextureNode('metalrough')
  const buffers: Buffers = { depth, normal, velocity: vel, viewZ: pre.getViewZNode(), time: uTime }

  const beauty = pass(scene, camera)
  const color = beauty.getTextureNode('output')

  // These two size themselves to the screen, not to the internal resolution, which doubles their cost for nothing.
  const lean = query.get('post') === 'new'
  let internal = 1
  const fullSize = renderer.getDrawingBufferSize.bind(renderer)
  const drawSize = (v: THREE.Vector2) => { fullSize(v); return v.set(Math.round(v.x * internal), Math.round(v.y * internal)) }
  const atDrawSize = (node: any) => {
    const run = node.updateBefore.bind(node)
    node.updateBefore = (f: any) => {
      renderer.getDrawingBufferSize = drawSize as any
      try { return run(f) } finally { renderer.getDrawingBufferSize = fullSize as any }
    }
  }

  let gi: any = null
  let bounced: any = null
  let reflect: any = null
  let context: any = null
  if (webgpu && o.gi !== false && !query.has('nogi')) {
    bounced = rtt(reprojectedBeauty(beauty, pre), null as any, null as any, lean ? { depthBuffer: false } : {})
    gi = ssgi(bounced, depth, normal, camera)
    gi.stepCount.value = 8
    gi.sliceCount.value = 2
    gi.giIntensity.value = o.gi?.intensity ?? 7
    gi.radius.value = o.gi?.radius ?? 6
    gi.thickness.value = o.gi?.thickness ?? 0.5
    gi.aoIntensity.value = o.gi?.ao ?? 1
    setUpOnce(gi)
    context = builtinIndirectDiffuseContext(
      vec4(gi.getGINode().sample(screenUV).rgb.mul(Math.PI), gi.getAONode().sample(screenUV).r.oneMinus()),
    )
  }
  if (webgpu && o.reflections && !query.has('noreflect')) {
    reflect = ssr(reprojectedBeauty(beauty, pre), depth, normal, { camera, stochastic: true, roughnessNode: mr.g, binaryRefine: false } as any)
    reflect.maxDistance.value = o.reflections.distance ?? 4
    reflect.thickness.value = o.reflections.thickness ?? 0.12
    reflect.intensity.value = o.reflections.intensity ?? 1
    reflect.quality.value = 0.25
    const hit = reflect.getHitDistanceNode()
    const stable: any = temporalReproject(reflect, depth, packed, vel, camera, { mode: 'specular', accumulate: false, normalDecode: decode, hitDistance: hit } as any)
    const clean: any = recurrentDenoise(stable, camera, { depth, normal, raw: reflect, hitDistance: hit, metalRoughness: mr, mode: 'specular', accumulate: true } as any)
    stable.setHistoryTexture(clean)
    atDrawSize(stable)
    atDrawSize(clean)
    const mirror = clean.getTextureNode().sample(screenUV)
    context = builtinIndirectSpecularContext(mirror, context)
  }
  if (context) (beauty as any).contextNode = context

  const steady: any = upscale(color, depth, vel, camera)
  let hdr: any = steady.getTextureNode ? steady.getTextureNode() : steady
  if (o.dof && !query.has('nodof')) {
    hdr = dof(hdr, buffers.viewZ, u.focus, u.focusRange, u.bokeh)
    if (lean) {
      // The soft edge of what is out of focus close by is one number per pixel, kept at half size. three works it out at full
      // size in four channels, which is sixteen times the memory. The narrower blur covers the same width at half size.
      const edge = hdr._CoCBlurNode
      edge.resolutionScale = 0.5
      edge.sigma = 0.5
      edge._horizontalRT.texture.format = edge._verticalRT.texture.format = THREE.RedFormat
    }
  }
  if (o.hdr) hdr = vec4(o.hdr(hdr, buffers))
  const glow: any = bloom(hdr, 0, 0, 0)
  glow.strength = u.bloom
  glow.radius = u.bloomRadius
  glow.threshold = u.bloomThreshold
  const lit = hdr.rgb.add(glow.rgb)

  const mapped = workingToColorSpace(vec4((toneMapping as any)(THREE.AgXToneMapping, u.exposure, lit).rgb, 1), THREE.SRGBColorSpace).rgb.clamp(0, 1)
  let film: any = mix(vec3(0.5), mapped, u.contrast)
  const luma = dot(film, vec3(0.2126, 0.7152, 0.0722))
  film = mix(vec3(luma), film, u.saturation)
  const shade = smoothstep(0.55, 0, luma)
  const light = smoothstep(0.35, 1, luma)
  film = film.mul(mix(vec3(1), (u.shadows as any).mul(2), shade)).mul(mix(vec3(1), (u.highlights as any).mul(2), light))
  film = film.mul(vec3(u.warmth.mul(0.09).add(1), 1, u.warmth.mul(-0.12).add(1)))
  film = film.mul(float(1).sub(u.lift)).add(u.lift)
  const off = screenUV.sub(0.5).mul(vec2(u.aspect.min(1.6), 1))
  film = film.mul(float(1).sub(smoothstep(0.25, 1.05, off.length().mul(1.25)).mul(u.vignette)))
  // Two hashes make a triangular distribution, which hides banding in dark gradients as well as looking like film.
  const cell = screenCoordinate.xy.add(u.frame.mul(vec2(47.13, 17.71)))
  const h1 = fract(sin(dot(cell, vec2(12.9898, 78.233))).mul(43758.5453))
  const h2 = fract(sin(dot(cell, vec2(39.3461, 11.135))).mul(24634.6345))
  film = film.add(h1.add(h2).sub(1).mul(u.grain.mul(pow(max(float(1).sub(luma), 0), 1.4).mul(0.8).add(0.35))))
  if (o.screen) film = vec4(o.screen(vec4(film, 1), buffers)).rgb
  film = film.mul(float(1).sub(u.fade))

  const pipeline = new THREE.RenderPipeline(renderer)
  pipeline.outputColorTransform = false
  pipeline.outputNode = vec4(film, 1)

  // --- size and quality
  // Bounce light is soft. At 0.7 it needs half the pixels, and side by side nobody could tell (glue, close up).
  const giScale = Number(query.get('gires') ?? 0.7)
  let tier = clampTier(Number(query.get('q') ?? remembered(o.slug) ?? (coarse ? 2 : 1)))
  const sized = new Set<(w: number, h: number) => void>()
  function size() {
    const w = innerWidth
    const h = innerHeight
    const t = TIERS[tier]
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(t.out / (w * h)))
    const s = Math.min(1, Math.sqrt(t.draw / (w * h * ratio * ratio))) * (o.scale ?? 1)
    internal = s
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h)
    pre.setResolutionScale(s)
    beauty.setResolutionScale(s)
    // It carries last frame's picture, which has no more pixels than this.
    if (bounced && lean) bounced.setResolutionScale(s)
    if (gi) {
      gi.resolutionScale = s * giScale
      gi.stepCount.value = t.gi
      gi.sliceCount.value = t.slices
    }
    if (reflect) reflect.resolutionScale = s
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    u.aspect.value = w / h
    for (const f of sized) f(w, h)
  }
  window.addEventListener('resize', size)

  /**
   * Compiles the scene's materials side by side. Left to the first draw they go one after another, which made a first
   * visit about twice as long. Whatever the world shows later still compiles when it first appears.
   */
  async function compile() {
    // Compiling skips what the camera cannot see, and most worlds only place their camera with the first frame. So all
    // of it counts as seen here, which also spares the hitch when somebody turns their head for the first time.
    const culled: THREE.Object3D[] = []
    scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o) } })
    // A mirror draws the whole scene once more in the middle of this, and would have its shaders made one by one.
    const render = renderer.render
    const g = gather()
    // The beauty pass asks for the pre-pass in the middle of its own compiling, in surroundings of its own. Every material was
    // then written out once more for those. Drawn in plain surroundings, what is already there will do.
    const three = renderer as any, plain = three.contextNode, masks = (pre as any)._mrt
    renderer.render = ((what: THREE.Object3D, eye: THREE.Camera) => {
      if (what !== scene) return render.call(renderer, what, eye)
      const around = three.contextNode
      if (masks && three.getMRT() === masks) three.contextNode = plain
      try { g.together(() => render.call(renderer, what, eye)) } finally { three.contextNode = around }
    }) as any
    // three widens small whole numbers (which bone moves a point) when it first sends them, then takes the shape for a new kind
    // and writes its shaders again. Widened beforehand they are written once.
    scene.traverse((o) => {
      for (const a of Object.values((o as THREE.Mesh).geometry?.attributes ?? {}) as THREE.BufferAttribute[]) {
        if (a.normalized || (a as any).isInterleavedBufferAttribute) continue
        if (a.array instanceof Uint16Array || a.array instanceof Uint8Array) a.array = new Uint32Array(a.array)
        else if (a.array instanceof Int16Array || a.array instanceof Int8Array) a.array = new Int32Array(a.array)
      }
    })
    try {
      // The pre-pass draws nothing see-through, but the pass forgets to say so when it compiles.
      const seeThrough = renderer.transparent
      renderer.transparent = false
      const first = (pre as any).compileAsync(renderer)
      renderer.transparent = seeThrough
      await first
      await (beauty as any).compileAsync(renderer)
      probe.boot.scene = Math.round(performance.now())
      await rest(g)
    } finally {
      renderer.render = render
      for (const o of culled) o.frustumCulled = true
    }
  }

  /**
   * What the passes above do not cover: shadows, effects, and everything the worlds draw on their own. The first frame
   * would compile these one after another. So a frame runs that asks for all of them at once and draws nothing that is
   * not there yet, and then we wait for the lot. The world takes its step first, as before every frame: some set up what
   * they draw there. Mirrors and the like draw the whole scene once more within that step and are treated the same way,
   * they are drawn again before anyone looks. Whatever else a world draws there may be drawn only this once, so it waits
   * for its shaders. Should this fail, the first real frame compiles what is missing, only slower.
   */
  async function rest(g: ReturnType<typeof gather>) {
    try {
      step(1 / 60)
      probe.boot.step = Math.round(performance.now())
      g.together(() => pipeline.render())
    } catch (e) { console.warn('[stage] the hidden first frame failed', e) }
    probe.boot.rest = g.asked.length
    await g.done()
  }

  /** Draws while asking for every shader at once, and leaves out whatever is not there yet. `done` waits for them all. */
  function gather() {
    const pipelines = (renderer as any)._pipelines
    const get = Object.getPrototypeOf(pipelines).getForRender
    const asked: Promise<void>[] = []
    // Shadows that are drawn only once would be drawn now, with parts missing.
    const once = new Set<any>()
    const note = () => scene.traverse((o: any) => { if (o.isLight && o.shadow && !o.shadow.autoUpdate && o.shadow.needsUpdate) once.add(o.shadow) })
    return {
      asked,
      together(draw: () => void) {
        note()
        // A mirror within a frame comes through here a second time, and must leave things as it found them.
        const was = pipelines.getForRender
        pipelines.getForRender = (object: any, promises: any = null) => get.call(pipelines, object, promises ?? asked)
        try { draw() } finally { pipelines.getForRender = was }
      },
      async done() {
        await Promise.all(asked)
        for (const shadow of once) shadow.needsUpdate = true
      },
    }
  }

  // --- clock
  const ticks: { f: Tick; order: number }[] = []
  let time = 0
  let dt = 1 / 60
  let frame = 0
  let last = 0
  let running = false
  const pace = lateness()
  const moves: { key: keyof Look; from: any; to: any; at: number; for: number }[] = []
  const timer = new THREE.GPUTimer(renderer)
  let costs: number[] | null = null
  const colorA = new THREE.Color()
  const colorB = new THREE.Color()

  function push() {
    u.exposure.value = grade.exposure
    u.contrast.value = grade.contrast
    u.saturation.value = grade.saturation
    u.warmth.value = grade.warmth
    // Kept as display values on purpose: they multiply the finished sRGB picture.
    u.shadows.value.set(grade.shadows).convertLinearToSRGB()
    u.highlights.value.set(grade.highlights).convertLinearToSRGB()
    u.lift.value = grade.lift
    u.vignette.value = grade.vignette
    u.grain.value = grade.grain
    u.bloom.value = grade.bloom
    u.bloomRadius.value = grade.bloomRadius
    u.bloomThreshold.value = grade.bloomThreshold
    u.focus.value = grade.focus
    u.focusRange.value = grade.focusRange
    u.bokeh.value = grade.bokeh
    u.fade.value = grade.fade
  }

  function animateLook() {
    for (let i = moves.length - 1; i >= 0; i--) {
      const m = moves[i]
      const k = m.for <= 0 ? 1 : Math.min(1, (time - m.at) / m.for)
      const e = k * k * (3 - 2 * k)
      if (typeof m.to === 'number') (grade as any)[m.key] = m.from + (m.to - m.from) * e
      else (grade as any)[m.key] = '#' + colorA.set(m.from).lerp(colorB.set(m.to), e).getHexString()
      if (k >= 1) moves.splice(i, 1)
    }
    push()
  }

  let told = false
  function step(seconds: number) {
    dt = seconds
    time += dt
    frame++
    uTime.value = time
    u.frame.value = frame % 1024
    // One thing that breaks must not take the picture with it.
    for (let i = 0; i < ticks.length; i++) try { ticks[i].f(dt, time) } catch (e) { if (!told) { told = true; console.error(e) } }
    animateLook()
  }

  function draw(now: number) {
    const real = last ? (now - last) / 1000 : 1 / 60
    last = now
    step(fixedClock ? 1 / 60 : Math.min(real, 1 / 20))
    if (costs) {
      timer.begin()
      pipeline.render()
      timer.end().then((r) => costs?.push(r?.delta ?? 0))
    } else pipeline.render()

    // Step down when frames stay late. Never back up while someone is watching: the switch is visible.
    if (!fixedClock && !query.has('lock') && frame > 90 && real < 0.2 && tier < TIERS.length - 1 && pace(real)) {
      tier++
      try { sessionStorage.setItem('quality:' + o.slug, String(tier)) } catch {}
      size()
    }
  }

  document.addEventListener('visibilitychange', () => { last = 0 })

  const st: Stage = {
    slug: o.slug, renderer, scene, camera, canvas, webgpu, uTime, gi, grade, steer: 1,
    get time() { return time },
    get dt() { return dt },
    get frame() { return frame },
    tick(f, order = 0) {
      const entry = { f, order }
      ticks.push(entry)
      ticks.sort((a, b) => a.order - b.order)
      return () => { const i = ticks.indexOf(entry); if (i >= 0) ticks.splice(i, 1) }
    },
    look(to, seconds = 0) {
      for (const key of Object.keys(to) as (keyof Look)[]) {
        for (let i = moves.length - 1; i >= 0; i--) if (moves[i].key === key) moves.splice(i, 1)
        if (seconds <= 0) (grade as any)[key] = to[key]
        else moves.push({ key, from: grade[key], to: to[key], at: time, for: seconds })
      }
      if (seconds <= 0) push()
    },
    async before(draw) {
      await unpacked()
      if (webgpu && !query.has('nopre')) {
        const g = gather()
        try { g.together(draw); await g.done() } catch (e) { console.warn('[stage] could not prepare', e) }
      }
      draw()
    },
    async ready() {
      if (running) return
      running = true
      size()
      push()
      probe.boot.world = Math.round(performance.now())
      await unpacked()
      probe.boot.pictures = Math.round(performance.now())
      if (webgpu && !query.has('nopre')) await compile()
      probe.boot.compiled = Math.round(performance.now())
      let hidden = 8
      // The front page opens a world while it is still flying towards its window. A page opened ahead like that gets no
      // animation frames, so its hidden ones are drawn here.
      for (; ahead() && hidden > 1; hidden--) {
        ;(renderer as any)._animation.updateFrame()
        draw(performance.now())
        await (renderer.backend as any).device?.queue.onSubmittedWorkDone()
      }
      renderer.setAnimationLoop(draw as any)
      // A few hidden frames let shadows, history buffers and pipelines settle before anyone looks.
      const until = frame + hidden
      await new Promise<void>((done) => { const off2 = st.tick(() => { if (frame >= until) { off2(); done() } }, 999) })
      probe.boot.ready = Math.round(performance.now())
      probe.ready = true
      // Lets go of the picture the front page left on the screen, see title.css.
      document.documentElement.classList.add('ready')
      setTimeout(() => { delete shaders._releasePipeline; delete shaders._releaseProgram }, 10e3)
    },
    resize(f) { sized.add(f); return () => sized.delete(f) },
    dispose() { renderer.setAnimationLoop(null); window.removeEventListener('resize', size); renderer.dispose(); canvas.remove() },
  }

  const probe = {
    /** Milliseconds of GPU work in one frame. The low end of many frames, since other programs share the GPU. */
    async gpu(n = 60) {
      costs = []
      while (costs.length < n) await new Promise(requestAnimationFrame)
      const ms = costs.filter((x) => x > 0).sort((x, y) => x - y)
      costs = null
      return ms[Math.floor(ms.length * 0.1)] ?? 0
    },
    /** Milliseconds since the page opened: this stage made, the world built and ready() called, shaders compiled, first pictures drawn. */
    boot: { stage: Math.round(performance.now()), world: 0, pictures: 0, compiled: 0, ready: 0, scene: 0, step: 0, rest: 0 },
    ready: false, get time() { return time }, get frame() { return frame }, get tier() { return tier }, webgpu, stage: st, pre }
  ;(window as any).__stage = probe
  return st
}

/**
 * Tells when frames have been late for a while. One hitch, or a handful, says that something was compiling or loading, not
 * that this machine is slow, so each frame counts for at most 1/30 s and it takes two seconds of late frames in a row.
 */
export function lateness() {
  let slow = 1 / 60
  let late = 0
  return (real: number) => {
    slow = damp(slow, Math.min(real, 1 / 30), 1.5, real)
    late = slow > 1 / 48 ? late + Math.min(real, 1 / 30) : 0
    if (late < 2) return false
    slow = 1 / 60
    late = 0
    return true
  }
}

/**
 * An effect that materials read from sets itself up again for every one of them, and each time counts as new, so a room
 * with forty materials compiled the bounce light forty times on a first visit. What it sets up never differs.
 */
function setUpOnce(node: any) {
  const setup = node.setup
  let made: any
  node.setup = (builder: any) => (made ??= setup.call(node, builder))
}

function clampTier(n: number) {
  return Number.isFinite(n) ? Math.max(0, Math.min(TIERS.length - 1, Math.round(n))) : 1
}

function remembered(slug: string) {
  try { return sessionStorage.getItem('quality:' + slug) } catch { return null }
}
