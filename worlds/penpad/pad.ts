// The pad: a block of offcuts gummed along the top, the living sheet on it, and one sheet that can be turned back.
import * as THREE from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { clamp, damp } from '@core/feel'
import type { Field } from './ink/field'
import { flatMaterial, pageMaterial, SH, sheet, SW, type PageLook, type Sheet } from './sheet'
import { both, own, plain, styled } from './stuff'

export const THICK = 0.0092
const OVER = Math.PI + 0.27
const ROLL = 0.021

export type Lie = 'flat' | 'held' | 'over' | 'gone'

export interface Pad {
  root: THREE.Group
  live: Sheet
  turning: Sheet
  lie: Lie
  /** 0 lies down .. 1 all the way over the top. */
  readonly open: number
  /** Metres per second at the free corner. The rustle follows it. */
  readonly speed: number
  /** World ray to millimetres on the sheet. Null when it misses. `any` keeps going past the edge. */
  toPage(ray: THREE.Ray, out: THREE.Vector2, any?: boolean): THREE.Vector2 | null
  /** Millimetres to the world, on the paper. */
  toWorld(x: number, y: number, out: THREE.Vector3): THREE.Vector3
  /** World position of the free corner, where a thumb would take it, or that many metres along the edge from there. */
  corner(out: THREE.Vector3, along?: number): THREE.Vector3
  nearCorner(ray: THREE.Ray): boolean
  overTurned(ray: THREE.Ray): boolean
  grab(): void
  /** Where the hand has the corner, pad space. */
  drag(ray: THREE.Ray): void
  release(): void
  /** 0 bound .. 1 torn right across, left to right. */
  rip: number
  /** Keep a flat picture of the page as it is, for the sheet that is about to be turned. */
  picture(): void
  /** The turned sheet is gone. */
  forget(): void
  press(x: number, y: number, amount: number): void
  /** Called when a turned sheet has come to lie on the pad again. */
  onDown?: () => void
  update(dt: number): void
}

export function pad(scene: THREE.Scene, f: Field, look: PageLook, cups: Parameters<typeof flatMaterial>[2]): Pad {
  const root = new THREE.Group()
  root.position.set(0.002, 0, 0.006)
  root.rotation.y = 0.042
  scene.add(root)

  // the block: sheets never quite line up
  const slices = 7
  for (let i = 0; i < slices; i++) {
    const h = (THICK - 0.0012) / slices
    const m = new THREE.Mesh(new RoundedBoxGeometry(SW - 0.0006, h, SH - 0.0006, 2, 0.0004), styled('edge'))
    m.position.set(Math.sin(i * 2.4) * 0.00035, 0.0012 + h * (i + 0.5), Math.cos(i * 1.7) * 0.00045)
    m.rotation.y = Math.sin(i * 3.1) * 0.0016
    m.castShadow = m.receiveShadow = true
    root.add(own(m))
  }
  const backing = new THREE.Mesh(new RoundedBoxGeometry(SW + 0.0016, 0.0013, SH + 0.0014, 2, 0.0004), styled('board'))
  backing.position.y = 0.00065
  backing.castShadow = backing.receiveShadow = true
  root.add(own(backing))

  // cloth tape over the gum, and what is left of the sheets that went before
  const tape = new THREE.Mesh(new RoundedBoxGeometry(SW + 0.0012, THICK + 0.0016, 0.013, 3, 0.0009), styled('cloth'))
  tape.position.set(0, THICK / 2 + 0.0004, -SH / 2 + 0.0042)
  tape.castShadow = tape.receiveShadow = true
  root.add(own(tape))
  root.add(stubs())

  const live = sheet(pageMaterial(f, look), 0.4)
  live.mesh.position.y = THICK
  root.add(live.mesh)
  const copy = f.album(2048, 1, 1)
  const turning = sheet(flatMaterial(copy.picture, false, cups), 0.4)
  turning.mesh.position.y = THICK + 0.0004
  turning.mesh.visible = false
  root.add(turning.mesh)

  const inv = new THREE.Matrix4(), local = new THREE.Ray(), v = new THREE.Vector3(), v2 = new THREE.Vector3()
  const pull = new THREE.Vector2(), pullV = new THREE.Vector2(), want = new THREE.Vector2(), near = new THREE.Vector2()
  let grabbed = 0, grabGoal = 0, speed = 0, settle = 1, wasOver = false
  const last = new THREE.Vector3()
  const full = 2 * SH - ROLL * Math.PI

  const toLocal = (ray: THREE.Ray) => { root.updateWorldMatrix(true, false); return local.copy(ray).applyMatrix4(inv.copy(root.matrixWorld).invert()) }

  const s: Pad = {
    root, live, turning, lie: 'flat', rip: 0,
    get open() { return clamp(pull.length() / full) },
    get speed() { return speed },
    toPage(ray, out, any) {
      const r = toLocal(ray)
      if (Math.abs(r.direction.y) < 1e-4) return null
      let h = 0
      for (let i = 0; i < 4; i++) {
        const t = (THICK + h - r.origin.y) / r.direction.y
        if (t < 0) return null
        out.set(r.origin.x + r.direction.x * t + SW / 2, r.origin.z + r.direction.z * t + SH / 2)
        h = out.x > 0 && out.x < SW && out.y > 0 && out.y < SH ? live.heightAt(out.x, out.y) : 0
      }
      const inside = out.x > 0.0004 && out.x < SW - 0.0004 && out.y > 0.0062 && out.y < SH - 0.0004
      out.multiplyScalar(1000)
      return inside || any ? out : null
    },
    toWorld(x, y, out) {
      const inside = x >= 0 && x <= SW * 1000 && y >= 0 && y <= SH * 1000
      out.set(x / 1000 - SW / 2, THICK + (inside ? live.heightAt(x / 1000, y / 1000) : 0), y / 1000 - SH / 2)
      return root.localToWorld(out)
    },
    corner(out, along = 0) {
      const which = turning.mesh.visible ? turning : live
      which.place(0.011 + along, SH - 0.0105, out)
      out.y += which.mesh.position.y
      return root.localToWorld(out)
    },
    nearCorner(ray) {
      if (s.lie !== 'flat') return false
      const p2 = s.toPage(ray, near, true)
      return !!p2 && p2.x > -14 && p2.y < SH * 1000 + 14 && p2.x / 20 + (SH * 1000 - p2.y) / 17 < 1
    },
    overTurned(ray) {
      if (s.lie !== 'over') return false
      const r = toLocal(ray)
      const t = (0.03 - r.origin.y) / r.direction.y
      const x = r.origin.x + r.direction.x * t, z = r.origin.z + r.direction.z * t
      return Math.abs(x) < SW / 2 && z < -SH / 2 + 0.012 && z > -SH * 1.4
    },
    grab() { wasOver = s.lie === 'over'; s.lie = 'held'; grabGoal = 1; settle = 0; turning.mesh.visible = true },
    drag(ray) {
      const r = toLocal(ray)
      // the corner rides an arc: high in the middle of its travel, low at either end
      const k = clamp(pull.length() / full)
      const h = THICK + 0.012 + Math.sin(k * Math.PI) * 0.075
      const t = (h - r.origin.y) / r.direction.y
      if (t < 0) return
      want.set(r.origin.x + r.direction.x * t + SW / 2, r.origin.z + r.direction.z * t + SH / 2 - SH)
      want.x = clamp(want.x, 0, SW * 0.9)
      want.y = clamp(want.y, -full, 0)
    },
    release() {
      if (s.lie !== 'held') return
      const over = pull.length() - pullV.y * 0.12 > full * (wasOver ? 0.8 : 0.42)
      s.lie = over ? 'over' : 'flat'
      grabGoal = over ? 1 : 0
      want.set(0, over ? -full : 0)
      settle = 0
    },
    picture() { copy.paste(0) },
    forget() { s.lie = 'flat'; turning.mesh.visible = false; pull.set(0, 0); pullV.set(0, 0); want.set(0, 0); grabbed = grabGoal = 0; turning.curl = 1; live.curl = 0.3; live.update() },
    press(x, y, amount) { live.press.x = x / 1000; live.press.z = y / 1000; live.press.amount = amount },
    update(dt) {
      // paper is light, but it drags air: quick to start, slow to settle
      if (s.lie === 'flat' && !turning.mesh.visible) {
        const c = Math.max(0, 1 - Math.hypot(live.press.x / 0.09, (SH - live.press.z) / 0.08)) * live.press.amount
        const goal = 1 - c * 0.9
        if (Math.abs(live.curl - goal) > 0.001 || live.press.amount > 0.001) { live.curl = damp(live.curl, goal, goal < live.curl ? 26 : 5, dt); live.update() }
        speed = 0
        return
      }
      const w = s.lie === 'held' ? 26 : 9.5, z = s.lie === 'held' ? 0.85 : 0.78
      const n = 3, k = dt / n
      for (let i = 0; i < n; i++) {
        pullV.x += (w * w * (want.x - pull.x) - 2 * z * w * pullV.x) * k
        pullV.y += (w * w * (want.y - pull.y) - 2 * z * w * pullV.y) * k
        pull.addScaledVector(pullV, k)
      }
      if (pull.y > 0) { pull.y *= 0.5; pullV.y *= -0.2 }
      grabbed = damp(grabbed, grabGoal, grabGoal ? 16 : 9, dt)
      settle += dt

      const D = pull.length()
      const kD = clamp(D / full)
      let dx = 0.76, dz = -0.65
      if (D > 1e-4) {
        const m = clamp(D / 0.05)
        dx = 0.76 + (pull.x / D - 0.76) * m; dz = -0.65 + (pull.y / D + 0.65) * m
      }
      let l = Math.hypot(dx, dz); dx /= l; dz /= l
      if (dz > -0.35) { dz = -0.35; dx = Math.sign(dx || 1) * Math.sqrt(1 - dz * dz) }
      // stiffness: slow at the start it stands up, by the end it has rolled right over
      const turn = (0.95 + (OVER - 0.95) * Math.pow(clamp(kD * 1.25), 0.8)) * grabbed
      const radius = ROLL + 0.02 * Math.sin(kD * Math.PI)
      const c = 1 - Math.cos(turn)
      let free = c < 1e-3 ? 0 : (D + radius * Math.sin(turn) - radius * turn * Math.cos(turn)) / c
      free *= clamp(grabbed * 1.4)
      free = Math.min(free, SH + 0.001)
      // the gum holds the whole top edge, so the fold has to straighten as it nears it
      if (free > SH * -dz) { dz = -Math.min(1, free / SH); dx = Math.sign(dx) * Math.sqrt(Math.max(0, 1 - dz * dz)) }
      l = Math.hypot(dx, dz)
      turning.bend.dx = dx / l; turning.bend.dz = dz / l
      turning.bend.free = free; turning.bend.radius = radius; turning.bend.turn = turn
      turning.curl = damp(turning.curl, s.lie === 'flat' ? 1 : 0, 6, dt)
      live.curl = damp(live.curl, 0.35, 6, dt)
      turning.update(); live.update()
      turning.place(0.004, SH - 0.004, v)
      v2.subVectors(v, last)
      speed = damp(speed, dt > 0 ? v2.length() / dt : 0, 24, dt)
      last.copy(v)
      if (s.lie === 'flat' && settle > 0.7 && D < 0.0012 && pullV.length() < 0.01) { turning.mesh.visible = false; pull.set(0, 0); pullV.set(0, 0); live.curl = turning.curl; live.update(); s.onDown?.() }
    },
  }
  return s
}

/** Ragged slips still in the gum. */
function stubs() {
  const n = 160, pos: number[] = [], idx: number[] = []
  let y = 0
  for (let i = 0; i <= n; i++) {
    const x = (i / n - 0.5) * (SW - 0.001)
    y += (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.0009 - y * 0.24
    pos.push(x, 0.0003, 0, x, 0.0012 + Math.sin(i * 0.31) * 0.0004, 0.0042 + y + Math.sin(i * 0.17) * 0.0009)
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
  const m = own(new THREE.Mesh(both(g), plain('#cfc6ae', 0.95)))
  m.position.set(0, THICK + 0.0009, -SH / 2 + 0.0098)
  m.castShadow = m.receiveShadow = true
  return m
}
