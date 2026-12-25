import * as THREE from 'three/webgpu'
import { exp, float, floor, fract, Fn, hash, int, Loop, select, smoothstep, texture, uint, uniform, uniformArray, uv, vec2, vec4 } from './tsl'
import type { Stage } from '@core/stage'
import { U } from './mood'
import { P } from './place'

export const FIELD = { x: -5.6, z: -6.6, w: 10.24, d: 6.4, nx: 1024, nz: 640 }

const seedOf = (ix: any, iz: any, n: any, k: any) =>
  uint(int(ix).add(4096)).mul(73856093).bitXor(uint(int(iz).add(4096)).mul(19349663)).bitXor(uint(int(n)).mul(83492791)).add(typeof k === 'number' ? uint(k * 7919 + 13) : uint(k).mul(7919).add(13))
export const dice = (ix: any, iz: any, n: any, k: any): any => hash(seedOf(ix, iz, n, k))

/** Three overlapping grids of falling drops. Rings, crowns and glints ask the same question and get the same answer. */
export const GRIDS = [{ s: 0.115, t: 0.47, k: 1, ring: 0.26 }, { s: 0.17, t: 0.61, k: 2, ring: 0.6 }, { s: 0.29, t: 0.83, k: 3, ring: 1.5 }]

/** For a grid cell and a time: where its drop lands, how long ago, how big it is, and whether it exists. */
export function drop(ix: any, iz: any, t: any, g: { s: any; t: any; k: any }) {
  const k = (n: number) => (typeof g.k === 'number' ? g.k + n : g.k.add(n))
  const phase = dice(ix, iz, 0, g.k)
  const turns = t.div(g.t).add(phase)
  const n = floor(turns)
  const age = fract(turns).mul(g.t)
  const x = float(ix).add(dice(ix, iz, n, k(10))).mul(g.s)
  const z = float(iz).add(dice(ix, iz, n, k(20))).mul(g.s)
  const big = dice(ix, iz, n, k(30))
  const there = dice(ix, iz, n, k(40)).lessThan(U.rain.mul(1.15))
  return { at: vec2(x, z), age, big, there }
}

/** Open to the sky? Drops do not land under the canvas. */
export const exposed = (x: any, z: any) => float(1).sub(
  smoothstep(P.edgeZ - 0.12, P.edgeZ + 0.02, z).mul(smoothstep(P.awnL - 0.02, P.awnL + 0.05, x)).mul(smoothstep(P.awnR + 0.02, P.awnR - 0.05, x)))

const PUSHES = 24

/** Real waves on the puddles: rings meet, pass through each other and come back from the kerb. */
export function waves(st: Stage) {
  const make = () => new THREE.RenderTarget(FIELD.nx, FIELD.nz, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
  let a = make(), b = make()
  const from = texture(a.texture)
  const now = texture(a.texture)
  const t = uniform(0)
  const step = 1 / 60
  const pushes = Array.from({ length: PUSHES }, () => new THREE.Vector4(0, 0, 1, 0))
  const uPush = uniformArray(pushes, 'vec4')
  let used = 0

  const mat = new THREE.NodeMaterial()
  mat.depthTest = mat.depthWrite = false
  mat.fragmentNode = Fn(() => {
    const at = uv()
    const px = vec2(1 / FIELD.nx, 1 / FIELD.nz)
    const c = from.sample(at).rg
    const sum = from.sample(at.add(vec2(px.x, 0))).r.add(from.sample(at.sub(vec2(px.x, 0))).r).add(from.sample(at.add(vec2(0, px.y))).r).add(from.sample(at.sub(vec2(0, px.y))).r)
    const x = at.x.mul(FIELD.w).add(FIELD.x), z = at.y.mul(FIELD.d).add(FIELD.z)
    const h: any = c.r.mul(2).sub(c.g).add(sum.sub(c.r.mul(4)).mul(0.22)).toVar()
    // short ripples die first
    h.assign(h.mul(0.972).add(sum.mul(0.25).mul(0.013)))
    for (const g of GRIDS) {
      const ix = floor(x.div(g.s)), iz = floor(z.div(g.s))
      const d = drop(ix, iz, t, g)
      const r2 = vec2(x, z).sub(d.at).lengthSq()
      const size = d.big.mul(0.006).add(0.011)
      const hit = select(d.there.and(d.age.lessThan(step)), exp(r2.div(size.mul(size)).negate()).mul(d.big.mul(0.5).add(0.45)).mul(g.ring), 0)
      h.subAssign(hit.mul(exposed(x, z)))
    }
    Loop(PUSHES, ({ i }: any) => {
      const p: any = uPush.element(i)
      h.addAssign(exp(vec2(x, z).sub(p.xy).lengthSq().div(p.z.mul(p.z)).negate()).mul(p.w))
    })
    // the kerb is a wall
    const wall = smoothstep(0.03, 0, z.sub(P.kerbZ).abs())
    h.mulAssign(float(1).sub(wall.mul(0.6)))
    const edge = smoothstep(0, 0.02, at.x).mul(smoothstep(1, 0.98, at.x)).mul(smoothstep(0, 0.02, at.y)).mul(smoothstep(1, 0.98, at.y))
    return vec4(h.clamp(-2, 2).mul(edge), c.r.mul(edge), 0, 1)
  })() as any
  const quad = new THREE.QuadMesh(mat)
  let owed = 0

  return {
    /** Height in r, sampled by world position. */
    node: now,
    push(x: number, z: number, radius: number, amount: number) {
      if (used < PUSHES) pushes[used++].set(x, z, radius, amount)
    },
    update(dt: number, time: number) {
      owed = Math.min(owed + dt, step * 2.5)
      while (owed >= step) {
        owed -= step
        t.value = time - owed
        from.value = a.texture
        const was = st.renderer.getRenderTarget()
        st.renderer.setRenderTarget(b)
        quad.render(st.renderer)
        st.renderer.setRenderTarget(was)
        const c = a; a = b; b = c
        now.value = a.texture
        for (let i = 0; i < used; i++) pushes[i].w = 0
        used = 0
      }
    },
  }
}
export type Waves = ReturnType<typeof waves>
