/**
 * Fur as real strands. Each one keeps two small memories: where it has just been pushed, and where strokes have taught it
 * to lie. The first springs back, the second takes a minute.
 */
import * as THREE from 'three/webgpu'
import {
  Fn, attribute, cameraPosition, cameraViewMatrix, cross, dot, float, instanceIndex, instancedArray, lights, max, mix, modelWorldMatrix, modelWorldMatrixInverse, positionPrevious, positionView, smoothstep,
  sqrt, uniform, uniformArray, varying, vec3, vec4,
} from 'three/tsl'
import type { Stage } from '@core/stage'
import { PANE, light, shadowOn, source, through } from '../sun.ts'

export interface Coat {
  count: number
  /** xyz root, w length */
  root: Float32Array
  /** normal xyz, w random */
  nrm: Float32Array
  flow: Float32Array
  /** linear colour, w how high it stands at the root 0..1 */
  col: Float32Array
  /** head, breath, tail, paw */
  tag: Float32Array
  width: number
}

export const rotate = (q: any, v: any) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2))
const part = (q: any, w: any) => vec4(q.xyz.mul(w), mix(float(1), q.w, w)).normalize()

/** Three soft bones and a breath: all a resting cat uses. Turns are quaternions kept in vec4s, the only kind a uniform can carry. */
export function bones() {
  const u = {
    head: uniform(new THREE.Vector4(0, 0, 0, 1)), headAt: uniform(new THREE.Vector3()), headBy: uniform(new THREE.Vector3()),
    tail: uniform(new THREE.Vector4(0, 0, 0, 1)), tailAt: uniform(new THREE.Vector3()), breath: uniform(0),
  }
  return {
    u,
    point(p: any, n: any, tag: any) {
      const q = p.add(n.mul(tag.y.mul(u.breath)))
      const h = rotate(part(u.head, tag.x), q.sub(u.headAt)).add(u.headAt).add((u.headBy as any).mul(tag.x))
      return rotate(part(u.tail, tag.z), h.sub(u.tailAt)).add(u.tailAt)
    },
    vector: (v: any, tag: any) => rotate(part(u.tail, tag.z), rotate(part(u.head, tag.x), v)),
  }
}
export type Bones = ReturnType<typeof bones>

/** How hair takes light: around the strand, through it when the sun is behind, and a narrow shine along it. */
class HairLight extends (THREE.LightingModel as any) {
  constructor(private o: { along: any; out: any; albedo: any; tip: any; thin: any }) { super() }
  direct({ lightDirection, lightColor, reflectedLight }: any) {
    const { along, out, albedo, tip, thin } = this.o
    const V = positionView.negate().normalize()
    const L = lightDirection
    const tl = dot(along, L), tv = dot(along, V)
    const around = sqrt(max(float(1).sub(tl.mul(tl)), 0))
    const nl = dot(out, L)
    const open = smoothstep(-0.5, 0.45, nl)
    const deep = mix(float(0.22), float(1), tip.mul(tip.mul(0.4).add(0.6)))
    const soft = around.mul(open).mul(deep).mul(nl.mul(0.38).add(0.62)).mul(0.92)
    // Looking into the light through a hair: this is the burning outline.
    const into = dot(V, L).negate().max(0)
    const glow = into.pow(5).mul(2.7).add(into.mul(0.5)).mul(smoothstep(-0.55, 0.25, nl)).mul(tip.mul(0.85).add(0.15)).mul(around).mul(thin)
    const shine = sqrt(max(float(1).sub(tl.mul(tl)), 0)).mul(sqrt(max(float(1).sub(tv.mul(tv)), 0))).sub(tl.mul(tv)).max(0).pow(26).mul(0.09).mul(open).mul(deep)
    reflectedLight.directDiffuse.addAssign(lightColor.mul(albedo.mul(soft).add(albedo.sqrt().mul(vec3(1, 0.86, 0.66)).mul(glow)).add(shine)).mul(0.36))
  }
  directRectArea({ lightColor, lightPosition, halfWidth, halfHeight, reflectedLight }: any) {
    const { out, albedo, tip } = this.o
    const to = lightPosition.sub(positionView)
    const d2 = dot(to, to)
    const area = halfWidth.length().mul(halfHeight.length()).mul(4)
    const nl = dot(out, to.normalize()).mul(0.5).add(0.5)
    reflectedLight.directDiffuse.addAssign(lightColor.mul(albedo).mul(area.div(d2.add(area))).mul(nl.mul(nl)).mul(tip.mul(0.7).add(0.3)).mul(0.55))
  }
  indirect(builder: any) {
    const { albedo, tip } = this.o
    const { irradiance, reflectedLight } = builder.context
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(albedo).mul(tip.mul(0.75).add(0.25)).mul(0.52))
    reflectedLight.indirectDiffuse.addAssign(boardsUp(dot(this.o.out, vec3(...UP).normalize())).mul(albedo).mul(tip.mul(0.75).add(0.25)))
  }
  start(builder: any) { builder.lightsNode.setupLights(builder, builder.lightsNode.getLightNodes(builder)); this.indirect(builder) }
}

/** The boards between you are lit, and they light the side of it that you can see. `UP` is as you see it. */
const UP = [0.1, -0.42, 0.9] as const
const boardsUp = (facing: any) => { const near = facing.mul(0.6).add(0.4).max(0); return (light.beam as any).mul(vec3(1, 0.70, 0.42)).mul(near.mul(near)).mul(light.near) }

/** The same hair, for a coat of a hundred thousand: what light gets to a hair has been worked out before it is drawn. */
class CoatLight extends HairLight {
  constructor(private q: { along: any; out: any; albedo: any; tip: any; thin: any; soft: any; sun: any }) { super(q) }
  isRequired() { return true }
  start(builder: any) {
    const { reflectedLight } = builder.context, { albedo, tip, soft, sun } = this.q
    this.direct({ lightDirection: cameraViewMatrix.mul(vec4(light.L as any, 0)).xyz, lightColor: (light.beam as any).mul(sun), reflectedLight })
    reflectedLight.indirectDiffuse.addAssign(soft.mul(albedo).mul(tip.mul(0.75).add(0.25)))
  }
}

export function hairMaterial(o: { along: any; out: any; albedo: any; tip: any; thin?: any }) {
  const m = new THREE.NodeMaterial() as any
  m.lights = true
  m.setupLightingModel = () => new HairLight({ thin: float(1), ...o })
  m.colorNode = o.albedo
  m.normalNode = o.out
  return m as THREE.NodeMaterial & Record<string, any>
}

export const CAPSULES = 14
export interface Touch { a: THREE.Vector4[]; b: THREE.Vector4[]; v: any; on: any }
export function touch(): Touch & { nodes: { a: any; b: any } } {
  const a = Array.from({ length: CAPSULES }, () => new THREE.Vector4(0, -9, 0, 0.01))
  const b = Array.from({ length: CAPSULES }, () => new THREE.Vector4(0, -9, 0, 0))
  return { a, b, v: uniform(new THREE.Vector3()), on: uniform(0), nodes: { a: uniformArray(a), b: uniformArray(b) } }
}

export function strands(st: Stage, c: Coat, rig: Bones | null, t: ReturnType<typeof touch> | null) {
  // a tapered blade: seven points, five triangles
  const g = new THREE.InstancedBufferGeometry()
  const rows = [0, 0.3, 0.64]
  const p: number[] = []
  for (const k of rows) p.push(-1, k, 0, 1, k, 0)
  p.push(0, 1, 0)
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 6])
  g.instanceCount = c.count
  const root = instancedArray(c.root, 'vec4') as any, nrm = instancedArray(c.nrm, 'vec4') as any, flow = instancedArray(c.flow, 'vec4') as any
  g.setAttribute('hairColor', new THREE.InstancedBufferAttribute(c.col, 4))
  const tags = instancedArray(c.tag, 'vec4') as any
  /** xyz soft light, w sun 0..1, or below nought for a hair on the far side of the animal, which nobody can see. */
  const lit = t ? (instancedArray(c.count, 'vec4') as any) : null
  const bend = t ? (instancedArray(c.count, 'vec4') as any) : null
  const lie = t ? (instancedArray(c.count, 'vec4') as any) : null
  let run: any = null
  const dt = uniform(1 / 60)
  if (t && bend && lie) {
    const kernel = Fn(() => {
      const i = instanceIndex
      const r = root.element(i), n = nrm.element(i).xyz
      const now = bend.element(i).toVar(), learnt = lie.element(i).toVar()
      const tipAt = r.xyz.add(n.mul(r.w.mul(0.5)))
      const press = float(0).toVar()
      const away = vec3(0).toVar()
      for (let k = 0; k < CAPSULES; k++) {
        const a = t.nodes.a.element(k) as any, b = t.nodes.b.element(k) as any
        const ab = b.xyz.sub(a.xyz)
        const h = dot(tipAt.sub(a.xyz), ab).div(dot(ab, ab).max(1e-7)).clamp(0, 1)
        const d = tipAt.sub(a.xyz.add(ab.mul(h)))
        const near = smoothstep(a.w.add(r.w.mul(0.75)).add(0.003), a.w.mul(0.7), d.length())
        press.assign(max(press, near))
        away.addAssign(d.normalize().mul(near))
      }
      const speed = (t.v as any).length()
      const drag = (t.v as any).sub(n.mul(dot(t.v as any, n)))
      const way = drag.div(drag.length().max(0.02))
      const teach = press.mul(smoothstep(0.015, 0.14, speed))
      learnt.assign(vec4(mix(learnt.xyz, way.mul(1.25), teach.mul(dt).mul(16).min(1)), learnt.w).mul(vec4(vec3(dt.mul(-0.022).exp()), 1)))
      const want = learnt.xyz.add(drag.mul(teach).mul(2.2)).add(away.sub(n.mul(dot(away, n))).mul(1.1))
      const k = dt.mul(mix(7, 26, press)).min(1)
      bend.element(i).assign(vec4((mix as any)(now.xyz, want, k), (mix as any)(now.w, press, (dt as any).mul((mix as any)(5, 30, press)).min(1))))
      lie.element(i).assign(learnt)
    })().compute(c.count)
    run = (d: number) => { dt.value = d; st.renderer.compute(kernel) }
  }

  // Light reaches a hair as a whole. Asked for every speck of every hair instead, it cost more than drawing them.
  let shade: ((mesh: THREE.Object3D, first: boolean) => void) | null = null
  if (lit && bend) {
    const world = uniform(new THREE.Matrix4()) as any, eye = uniform(new THREE.Vector3()) as any, up = uniform(new THREE.Vector3()) as any, take = uniform(1) as any
    const kernel = Fn(() => {
      const i = instanceIndex
      const r = root.element(i).toVar(), n0 = nrm.element(i).toVar(), tg = tags.element(i).toVar(), f = flow.element(i).xyz.add(bend.element(i).xyz.mul(1.5)).toVar()
      // Halfway along the hair, as it lies now.
      const half = r.xyz.add(n0.xyz.mul(r.w.mul(0.15))).add(f.sub(n0.xyz.mul(dot(f, n0.xyz))).normalize().mul(r.w.mul(0.4)))
      const p = world.mul(vec4(rig ? rig.point(half, n0.xyz, tg) : half, 1)).xyz.toVar()
      const n = world.mul(vec4(rig ? rig.vector(n0.xyz, tg) : n0.xyz, 0)).xyz.normalize().toVar()
      // Ask about the sun from a little outside the coat, or every hair would sit in the shade of its own skin.
      const sun = through(p).mul(shadowOn(p.add(n.mul(0.010)).add(light.L.mul(0.014)), n, n0.w.mul(43.7).add(light.frame.mul(2.399))))
      const to = vec3(...PANE.at).sub(p).toVar(), d2 = dot(to, to), area = PANE.w * PANE.h, nl = dot(n, to.normalize()).mul(0.5).add(0.5)
      const soft = source.soft!(p, n).mul(0.52).add(boardsUp(dot(n, up))).add((light.sky as any).mul(PANE.gain * 0.55).mul(float(area).div(d2.add(area))).mul(nl.mul(nl)))
      const was = lit.element(i).toVar()
      const now = (mix as any)(vec4(was.xyz, was.w.max(0)), vec4(soft, sun), take)
      // Long hair shows over the edge from further round.
      const gone = dot(n, eye.sub(p).normalize()).lessThan(r.w.mul(-14).sub(0.22))
      lit.element(i).assign(vec4(now.xyz, gone.select(-1, now.w)))
    })().compute(c.count)
    shade = (mesh, first) => {
      if (!source.key?.shadow.map) return
      world.value.copy(mesh.matrixWorld)
      eye.value.copy(st.camera.position)
      up.value.set(...UP).transformDirection(st.camera.matrixWorld)
      take.value = first ? 1 : 0.3
      st.renderer.compute(kernel)
    }
  }

  const R = root.toAttribute(), N0 = nrm.toAttribute(), F0 = flow.toAttribute()
  const col = attribute('hairColor', 'vec4') as any, tag = tags.toAttribute()
  const B = bend ? bend.toAttribute() : vec4(0)
  const k = attribute('position', 'vec3').y as any, side = attribute('position', 'vec3').x as any
  const n = N0.xyz, rnd = N0.w
  const dir0 = F0.xyz.add(B.xyz.mul(1.5))
  const lay = dir0.sub(n.mul(dot(dir0, n))).normalize()
  const stand = col.w.mul(float(1).sub(B.w.mul(0.86))).mul(rnd.mul(0.4).add(0.8))
  const L = R.w.mul(mix(1, 0.93, B.w))
  // Rises off the skin, then lies down along it.
  const rise = k.sub(k.mul(k).mul(0.62)).mul(stand)
  const run2 = k.mul(float(1).sub(stand.mul(0.45)))
  const here = R.xyz.add(n.mul(rise.mul(L).sub(0.0006))).add(lay.mul(run2.mul(L)))
  const tangent = n.mul(float(1).sub(k.mul(1.24)).mul(stand)).add(lay.mul(float(1).sub(stand.mul(0.45)))).normalize()
  const P = rig ? rig.point(here, n, tag) : here
  const T = rig ? rig.vector(tangent, tag) : tangent
  const N = rig ? rig.vector(n, tag) : n
  const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz
  const view = eye.sub(P)
  const across = cross(T, view).normalize()
  const wide = max(uniform(c.width).mul(rnd.mul(0.5).add(0.75)), view.length().mul(0.00036)).mul(float(1).sub(k.mul(k).mul(0.8)))
  const place = P.add(across.mul(side.mul(wide)))
  const toView = (v: any) => cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(v, 0))).xyz.normalize()
  const hair = {
    along: varying(toView(T)).normalize(), out: varying(toView(N)).normalize(), tip: varying(k),
    albedo: (varying(col.xyz.pow(vec3(1.22)).mul(1.18).mul(rnd.mul(0.42).add(0.8))) as any).mul((varying(k) as any).mul(0.35).add(0.75)),
  }
  const m = hairMaterial(hair)
  const got = lit ? lit.toAttribute() : null
  // The motion pass would otherwise compare a hair with the flat blade it is cut from, and never let it settle.
  m.positionNode = (Fn as any)(() => { const at = (got ? got.w.lessThan(0).select(R.xyz, place) : place).toVar(); positionPrevious.assign(at); return at })()
  m.side = THREE.DoubleSide
  if (got) {
    const ready = varying(got) as any
    m.lights = false
    m.lightsNode = lights([])
    m.setupLightingModel = () => new CoatLight({ thin: float(1), ...hair, soft: ready.xyz, sun: ready.w }) as any
  } else m.receivedShadowPositionNode = varying(modelWorldMatrix.mul(vec4(P.add(N.mul(0.010)), 1)).xyz).add(light.L.mul(0.014))
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.receiveShadow = !got
  mesh.castShadow = false
  return { mesh, run: run as ((d: number) => void) | null, shade: shade as ((mesh: THREE.Object3D, first: boolean) => void) | null }
}
