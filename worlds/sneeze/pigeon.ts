import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { damp, drift, random, smooth } from '@core/feel'
import { plain } from './matter.ts'
import { TABLE_Y } from './room.ts'
import { WALL, WINDOW } from './sun.ts'

/** It got in at some point in October. It leaves today, thinks better of it, and has been on your table ever since. */
export function pigeon(scene: THREE.Scene) {
  const rnd = random(5)
  const root = new THREE.Group()
  const home = new THREE.Vector3(WALL - 0.02, WINDOW.sill - 0.065, WINDOW.z + 0.5)
  root.position.copy(home); root.rotation.y = -0.7
  scene.add(root)
  const coat = plumage()
  const feather = plain({ color: '#767c87', rough: 0.75, grit: 0.2, fine: 90 }), skinM = plain({ map: coat, rough: 0.62, grit: 0.12, fine: 140 })
  const dark = plain({ color: '#2a2b30', rough: 0.6 }), pink = plain({ color: '#a5493d', rough: 0.55 }), pale = plain({ color: '#c3c7cd', rough: 0.8, grit: 0.12, fine: 90 }), amber = plain({ color: '#d9641c', rough: 0.2 })

  // Everything that turns, turns about its middle. +z is where the beak points.
  const MID = 0.1
  const body = new THREE.Group(); body.position.y = MID; root.add(body)
  /** from the tail to the throat: along, up, half as wide, half as deep. The last two are only there for the wings to lie on. */
  const RINGS = [[-0.17, 0.052, 0.012, 0.007], [-0.135, 0.062, 0.018, 0.011], [-0.105, 0.07, 0.026, 0.02], [-0.07, 0.079, 0.041, 0.035], [-0.03, 0.09, 0.054, 0.049], [0.008, 0.103, 0.0605, 0.0565], [0.036, 0.121, 0.057, 0.057], [0.054, 0.142, 0.046, 0.047], [0.063, 0.163, 0.034, 0.0345], [0.067, 0.182, 0.0255, 0.026], [0.07, 0.2, 0.0205, 0.021], [0.073, 0.214, 0.0175, 0.0185]]
  const spine = new THREE.CatmullRomCurve3(RINGS.map(([z, y]) => new THREE.Vector3(0, y - MID, z)))
  const LAST = RINGS.length - 1, sp = new THREE.Vector3(), st = new THREE.Vector3()
  /** a place on it: k counts rings, `round` goes from the back over its left side to the belly, `off` is how far above the skin */
  const on = (k: number, round: number, off: number, out: THREE.Vector3) => {
    const i = Math.min(LAST - 1, Math.floor(k)), u = k - i, w = u * u * (3 - 2 * u)
    spine.getPoint(k / LAST, sp); spine.getTangent(k / LAST, st)
    const rx = RINGS[i][2] + (RINGS[i + 1][2] - RINGS[i][2]) * w + off, ry = RINGS[i][3] + (RINGS[i + 1][3] - RINGS[i][3]) * w + off
    const c = Math.cos(round) * ry
    return out.set(Math.sin(round) * rx, sp.y + c * st.z, sp.z - c * st.y)
  }
  const grid = (nu: number, nv: number, at: (u: number, v: number, out: THREE.Vector3) => THREE.Vector3, tex: (u: number, v: number) => [number, number]) => {
    const pos: number[] = [], uvs: number[] = [], idx: number[] = [], p = new THREE.Vector3()
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { at(i / nu, j / nv, p); pos.push(p.x, p.y, p.z); uvs.push(...tex(i / nu, j / nv)) }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals(); return g
  }
  const NU = 30, NV = 28, FROM = 2
  const skinG = grid(NU, NV, (u, v, o) => on(FROM + u * (LAST - FROM), v * 2 * Math.PI, 0, o), (u, v) => [0.01 + u * 0.98, 0.505 + (v < 0.5 ? v * 2 : 2 - v * 2) * 0.49])
  const still = Float32Array.from(skinG.attributes.position.array as Float32Array)
  body.add(new THREE.Mesh(skinG, skinM))
  /** The throat is one skin with the rest, so it is bent and not turned. */
  const NAPE = new THREE.Vector3(0, 0.128 - MID, 0.034), CROWN = new THREE.Vector3(0, 0.214 - MID, 0.073)
  const neck = { x: 0, z: 0 }, was = { x: 9, z: 9 }
  const bend = () => {
    if (Math.abs(neck.x - was.x) + Math.abs(neck.z - was.z) < 0.002) return
    was.x = neck.x; was.z = neck.z
    const P = skinG.attributes.position.array as Float32Array, Q = skinG.attributes.normal.array as Float32Array
    for (let i = 0; i <= NU; i++) {
      const w = smooth(i / NU, 0.42, 0.92); if (w === 0) continue
      const cx = Math.cos(neck.x * w), sx = Math.sin(neck.x * w), cz = Math.cos(neck.z * w), sz = Math.sin(neck.z * w)
      for (let j = 0; j <= NV; j++) {
        const o = (i * (NV + 1) + j) * 3, x = still[o], y0 = still[o + 1] - NAPE.y, z0 = still[o + 2] - NAPE.z
        const y = y0 * cx - z0 * sx, z = y0 * sx + z0 * cx
        P[o] = x * cz - y * sz; P[o + 1] = x * sz + y * cz + NAPE.y; P[o + 2] = z + NAPE.z
      }
    }
    skinG.attributes.position.needsUpdate = true; skinG.computeVertexNormals()
    for (let i = 0; i <= NU; i++) { const a = i * (NV + 1) * 3, b = a + NV * 3; for (let c = 0; c < 3; c++) Q[a + c] = Q[b + c] = (Q[a + c] + Q[b + c]) / 2 }
    const y0 = CROWN.y - NAPE.y, z0 = CROWN.z - NAPE.z, y = y0 * Math.cos(neck.x) - z0 * Math.sin(neck.x)
    head.position.set(-y * Math.sin(neck.z), y * Math.cos(neck.z) + NAPE.y, y0 * Math.sin(neck.x) + z0 * Math.cos(neck.x) + NAPE.z)
  }
  /** one flight feather, root at (x, z), pointing backwards and `out` radians to the side, a little rolled so that they lie like tiles */
  const quill = (s: number, x: number, z: number, out: number, long: number, wide: number, i: number) => {
    const sh = new THREE.Shape(); sh.moveTo(-wide * 0.22, 0); sh.quadraticCurveTo(-wide * 0.62, -long * 0.6, -wide * 0.3, -long * 0.93); sh.quadraticCurveTo(0, -long * 1.04, wide * 0.34, -long * 0.9); sh.quadraticCurveTo(wide * 0.5, -long * 0.5, wide * 0.22, 0)
    return new THREE.ExtrudeGeometry(sh, { depth: 0.0011, bevelEnabled: false, curveSegments: 5 }).rotateX(Math.PI / 2).rotateZ(0.13 * s).rotateY(-out * s).translate(x * s, 0.0004 * i, z)
  }
  const fan = [-3, -2, -1, 0, 1, 2, 3].map((i) => quill(1, i * 0.0035, 0, i * 0.045, 0.125 - Math.abs(i) * 0.004, 0.026, 3 - Math.abs(i)))
  const tail = new THREE.Mesh(mergeGeometries(fan)!, dark); tail.position.set(0, 0.066 - MID, -0.09); tail.rotation.x = -0.24; body.add(tail)
  // the head: a skull that runs out into the bill, with the white bit where the two meet
  const head = new THREE.Group(); body.add(head)
  const skull = grid(16, 18, (u, v, o) => {
    const z = -0.021 + 0.047 * u, r = 0.0192 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 0.86) / 1.14, 2.3)))
    return o.set(Math.sin(v * 2 * Math.PI) * r * 0.86, Math.cos(v * 2 * Math.PI) * r * (v > 0.25 && v < 0.75 ? 0.92 : 1) - u * u * 0.004 + 0.004, z)
  }, () => [0.985, 0.8])
  head.add(new THREE.Mesh(skull, skinM))
  head.add(new THREE.Mesh(new THREE.ConeGeometry(0.0043, 0.019, 10).rotateX(Math.PI / 2 + 0.24).scale(0.8, 1, 1).translate(0, -0.0035, 0.0325), dark))
  head.add(new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8).scale(0.0046, 0.0032, 0.0052).rotateX(0.35).translate(0, 0.0012, 0.0262), pale))
  for (const s of [-1, 1]) {
    head.add(new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10).scale(0.0022, 0.0047, 0.0047).translate(s * 0.0146, 0.0052, 0.0075), amber))
    head.add(new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8).scale(0.0018, 0.0025, 0.0025).translate(s * 0.0158, 0.0052, 0.0078), dark))
  }
  const legs = new THREE.Group(); root.add(legs)
  for (const s of [-1, 1]) {
    const l = [new THREE.CylinderGeometry(0.0062, 0.0031, 0.056, 8).translate(s * 0.022, 0.03, -0.002).toNonIndexed()]
    for (const a of [-0.55, 0, 0.55, Math.PI]) l.push(new THREE.CapsuleGeometry(0.0025, a > 3 ? 0.012 : 0.027, 3, 6).rotateX(Math.PI / 2).translate(0, 0.0028, a > 3 ? 0.008 : 0.016).rotateY(a).translate(s * 0.022, 0, 0).toNonIndexed())
    legs.add(new THREE.Mesh(mergeGeometries(l)!, pink))
  }
  // a wing put away: it lies round the flank like a hand round a cup, and its tip crosses the other one over the tail
  const folded = [-1, 1].map((s) => {
    const g = grid(22, 10, (u, v, o) => {
      const k = 6.9 - u * 6.9, w = Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, u * 0.93 + 0.07), 0.62)), 0.55)
      const mid = 1.12 - u * 0.55, half = 0.62 * w + 0.03, edge = 1 - Math.pow(Math.abs(v * 2 - 1), 3)
      on(k, mid + (v * 2 - 1) * half, -0.0025 + edge * (0.0085 - u * 0.002) + smooth(u, 0.6, 1) * 0.006, o); o.x *= s; return o
    }, (u, v) => [0.01 + u * 0.98, 0.01 + v * 0.48])
    const m = new THREE.Mesh(g, skinM); body.add(m); return m
  })
  const arms = new THREE.Group(); arms.position.set(0, 0.108 - MID, 0.012); arms.rotation.x = -0.36; body.add(arms)
  // and one in use, in two parts
  const wings = [-1, 1].map((s) => {
    const inner = new THREE.Group(), outer = new THREE.Group()
    inner.position.set(s * 0.045, 0.03, 0.035)
    const sheet = (pts: [number, number][]) => { const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x * s, z))); return new THREE.ExtrudeGeometry(sh, { depth: 0.003, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.0015, bevelSegments: 1 }).rotateX(Math.PI / 2) }
    const few = (n: number, f: (i: number, k: number) => THREE.BufferGeometry) => mergeGeometries(Array.from({ length: n }, (_, i) => f(i, i / (n - 1))))!
    const bar = (z: number) => sheet([[0.01, z], [0.135, z + 0.004], [0.135, z - 0.009], [0.01, z - 0.012]]).scale(1, 2.2, 1).translate(0, 0.0024, 0)
    inner.add(
      new THREE.Mesh(sheet([[0, 0.035], [0.07, 0.04], [0.14, 0.03], [0.145, -0.02], [0.07, -0.032], [0, -0.03]]), pale),
      new THREE.Mesh(few(9, (i, k) => quill(s, 0.008 + k * 0.132, -0.018, 0.02 + k * 0.1, 0.084 + k * 0.01, 0.026, i)), feather),
      new THREE.Mesh(mergeGeometries([bar(-0.042), bar(-0.066)])!, dark),
    )
    outer.position.x = s * 0.135
    outer.add(
      new THREE.Mesh(sheet([[0, 0.03], [0.05, 0.026], [0.1, 0.008], [0.09, -0.012], [0.04, -0.022], [0, -0.022]]), pale),
      new THREE.Mesh(few(10, (i, k) => quill(s, 0.004 + k * 0.092, -0.012 + k * 0.014, 0.12 + Math.pow(k, 1.15) * 1.12, 0.1 + 0.055 * Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.5) - k * k * 0.012, 0.024, i)), feather),
    )
    inner.add(outer); arms.add(inner)
    return { s, inner, outer }
  })
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { const m = o as THREE.Mesh; m.castShadow = m.receiveShadow = true } })
  root.scale.setScalar(1.12)

  let t = 0, gone = -1, bob = 0, nextBob = 1, turn = 0, want = 0, open = 0
  // down the beam, past the one with the beard, across the front of you, and out past your left ear
  const path = new THREE.CatmullRomCurve3([home.clone(), new THREE.Vector3(4.0, 3.1, -7.5), new THREE.Vector3(2.3, 2.45, -5.5), new THREE.Vector3(0.9, 1.84, -4.0), new THREE.Vector3(0.0, 1.5, -2.85), new THREE.Vector3(-0.56, 1.34, -1.75), new THREE.Vector3(-1.45, 1.42, -0.95), new THREE.Vector3(-2.9, 1.95, -0.1), new THREE.Vector3(-4.0, 3.0, 1.6)])
  // back in over your left shoulder, and down among the papers
  const STAND = new THREE.Vector3(-0.86, TABLE_Y + 0.004, -1.12), FACING = 0.62
  const way = new THREE.CatmullRomCurve3([new THREE.Vector3(-1.9, 1.75, 0.5), new THREE.Vector3(-1.75, 1.66, -0.5), new THREE.Vector3(-1.42, 1.42, -1.2), new THREE.Vector3(-1.02, 1.08, -1.28), STAND])
  let heading = 0, bank = 0, landing = -1, shaking = -1
  const a = new THREE.Vector3(), b = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), ahead = new THREE.Vector3(0, 0, 1), roll = new THREE.Quaternion()
  const api = {
    root,
    leave() { if (gone < 0) { gone = 0; t = 0 } },
    /** Comes in again and lands in front of you. */
    land() { landing = 0; gone = -1; root.visible = legs.visible = true; root.position.copy(way.points[0]); open = 1 },
    /** Every feather once round and back where it was. */
    shake() { if (landing >= 1) shaking = 0 },
    /** For the next time: on the sill again, as if there had been two of them all along. */
    home() { gone = landing = shaking = -1; root.visible = legs.visible = true; root.position.copy(home); root.rotation.set(0, -0.7, 0); body.scale.setScalar(1); open = 0 },
    step(dt: number) {
      t += dt
      if (landing >= 0 && landing < 1) {
        landing = Math.min(1, landing + dt / 1.35)
        const k = 1 - Math.pow(1 - landing, 1.7)
        way.getPoint(k, a); way.getPoint(Math.min(1, k + 0.03), b); root.position.copy(a)
        // the last of it is all brakes: body upright, tail wide, feet first
        const flare = smooth(landing, 0.45, 0.85) * smooth(landing, 1, 0.94)
        const h = landing < 0.7 ? Math.atan2(b.x - a.x, b.z - a.z) : FACING
        root.rotation.set(-flare * 0.75, dt > 0 ? root.rotation.y + Math.atan2(Math.sin(h - root.rotation.y), Math.cos(h - root.rotation.y)) * (1 - Math.exp(-9 * dt)) : root.rotation.y, 0)
        open = 1; tail.scale.x = 1 + flare * 1.3; legs.visible = landing > 0.5; head.rotation.set(-0.1, 0, 0); neck.x = 0.35
        if (landing >= 1) { root.position.copy(STAND); root.rotation.set(0, FACING, 0); nextBob = 0.4; want = 0.5 }
      } else if (gone < 0) {
        open = damp(open, 0, 9, dt); tail.scale.x = damp(tail.scale.x, 1, 6, dt)
        if (landing >= 1) root.rotation.x = damp(root.rotation.x, 0, 10, dt)
        nextBob -= dt
        if (nextBob < 0) { nextBob = rnd.range(0.3, 2.6); want = rnd.range(-0.9, 0.9); bob = 1 }
        bob = damp(bob, 0, 11, dt); turn = damp(turn, want, 22, dt)
        head.rotation.set(0.06 + bob * 0.12, turn, drift(t * 0.7, 3) * 0.12)
        neck.x = 0.06 - bob * 0.2 + drift(t * 0.4, 4) * 0.05
        body.position.y = MID + drift(t * 0.5, 9) * 0.002
        if (shaking >= 0) {
          shaking += dt
          // it swells first, then all of it goes at once, then it is thin again and looks at you
          const puff = smooth(shaking, 0, 0.32) * smooth(shaking, 1.75, 1.3), rattle = smooth(shaking, 0.28, 0.4) * smooth(shaking, 1.3, 0.95)
          body.scale.set(1 + puff * 0.24, 1 + puff * 0.2, 1 + puff * 0.04); body.rotation.z = Math.sin(shaking * 2 * Math.PI * 9.5) * 0.3 * rattle
          neck.z = -Math.sin(shaking * 2 * Math.PI * 9.5 - 0.7) * 0.42 * rattle; head.rotation.z = neck.z * 1.6; tail.rotation.y = Math.sin(shaking * 2 * Math.PI * 9.5 - 1.4) * 0.35 * rattle
          for (const [i, f] of folded.entries()) { f.rotation.z = Math.sin(shaking * 2 * Math.PI * 19 + i) * 0.07 * rattle; f.scale.x = 1 + puff * 0.1 + rattle * 0.12 }
          if (puff > 0) head.rotation.x += puff * 0.3
          if (shaking > 1.8) { shaking = -1; body.scale.setScalar(1); body.rotation.z = neck.z = tail.rotation.y = 0; want = 0; nextBob = 1.6 }
        }
      } else if (gone < 6) {
        gone += dt
        open = damp(open, 1, 14, dt)
        legs.visible = gone < 0.25
        const k = Math.min(1, Math.pow(gone / 3.6, 1.12))
        path.getPoint(k, a); path.getPoint(Math.min(1, k + 0.02), b)
        root.position.copy(a)
        const h = Math.atan2(b.x - a.x, b.z - a.z), veer = dt > 0 ? Math.atan2(Math.sin(h - heading), Math.cos(h - heading)) / dt : 0
        heading = h; bank = damp(bank, Math.max(-0.7, Math.min(0.7, -veer * 0.35)), 6, dt)
        root.quaternion.slerp(q.setFromRotationMatrix(m.lookAt(b, a, up)).multiply(roll.setFromAxisAngle(ahead, bank)), 1 - Math.exp(-9 * dt))
        head.rotation.set(-0.1, 0, 0); neck.x = 0.62
        tail.scale.x = damp(tail.scale.x, gone > 1.2 && gone < 2.6 ? 2 : 1.2, 6, dt); body.position.y = MID - Math.sin(t * 2 * Math.PI * 8.5 - 0.5) * 0.011 * open * (gone > 1.95 && gone < 2.8 ? 0.2 : 1)
        if (k >= 1) root.visible = false
      } else gone += dt
      // it stops beating for a moment as it goes by, with everything spread, the way they come in over a square
      const beat = t * 2 * Math.PI * (landing >= 0 && landing < 1 ? 10.5 : 8.5), glide = gone > 0 ? smooth(gone, 1.95, 2.15) * smooth(gone, 2.8, 2.6) : 0
      const flying = open > (landing >= 1 ? 0.6 : 0.12)
      for (const f of folded) f.visible = !flying
      arms.visible = flying
      bend()
      if (flying) for (const w of wings) {
        const flap = Math.sin(beat), late = Math.sin(beat - 0.9)
        w.inner.rotation.set((1 - open) * 0.1, w.s * (1 - open) * 1.32, w.s * (open * (0.25 + glide * 0.12 + flap * (0.85 - glide * 0.72)) - (1 - open) * 1.1))
        w.outer.rotation.set(0, w.s * (1 - open) * 0.35, w.s * open * (0.1 - glide * 0.16 + late * (0.7 - glide * 0.6)))
      }
    },
  }
  return api
}

/** What it wears: the upper half of the picture goes round the body from the tail to the crown and from the back to the belly, the lower half is a wing. */
function plumage() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S
  const x = c.getContext('2d')!, r = random(31)
  // the crown of the picture is v = 1
  const H = S / 2
  let g = x.createLinearGradient(0, 0, S, 0)
  for (const [k, col] of [[0, '#a9afb8'], [0.16, '#c9ccd1'], [0.32, '#8d949f'], [0.5, '#7f8692'], [0.62, '#6f6a7c'], [0.7, '#6c4f73'], [0.78, '#3c6a5c'], [0.87, '#2f6156'], [0.93, '#4a5563'], [1, '#5c6370']] as const) g.addColorStop(k, col)
  x.fillStyle = g; x.fillRect(0, 0, S, H)
  // paler underneath
  const under = x.createLinearGradient(0, 0, 0, H); under.addColorStop(0, 'rgba(208,206,210,.3)'); under.addColorStop(0.6, 'rgba(160,160,170,0)'); x.fillStyle = under; x.fillRect(0, 0, S * 0.7, H)
  // the neck is two colours depending on where you stand
  for (let i = 0; i < 260; i++) { const u = r.range(0.64, 0.9), v = r.range(0, H); x.fillStyle = r.chance(0.5) ? 'rgba(120,80,140,.16)' : 'rgba(70,150,116,.18)'; x.beginPath(); x.ellipse(u * S, v, r.range(3, 9), r.range(5, 14), 0, 0, 7); x.fill() }
  const scales = (y0: number, y1: number, from: number, to: number, size: number, ink: string, light: string) => {
    for (let u = to; u > from; u -= size * 0.62) for (let y = y0 - size, n = 0; y < y1 + size; y += size * 0.9, n++) {
      const cx = u + r.range(-1, 1), cy = y + (Math.round((to - u) / (size * 0.62)) % 2) * size * 0.45
      x.beginPath(); x.arc(cx, cy, size * 0.55, Math.PI * 0.5, Math.PI * 1.5); x.strokeStyle = ink; x.lineWidth = 1.4; x.stroke()
      x.beginPath(); x.arc(cx + 2, cy, size * 0.5, Math.PI * 0.6, Math.PI * 1.4); x.strokeStyle = light; x.lineWidth = 1; x.stroke()
    }
  }
  x.save(); x.beginPath(); x.rect(0, 0, S, H); x.clip(); scales(0, H, 0, S * 0.94, 19, 'rgba(26,28,40,.34)', 'rgba(255,255,255,.16)'); x.restore()
  // the wing, from the shoulder to the tip
  g = x.createLinearGradient(0, 0, S, 0); g.addColorStop(0, '#9aa1ab'); g.addColorStop(0.35, '#b1b6be'); g.addColorStop(0.62, '#a2a8b1'); g.addColorStop(0.74, '#5a5d66'); g.addColorStop(1, '#2c2d33')
  x.save(); x.beginPath(); x.rect(0, H, S, H); x.clip()
  x.fillStyle = g; x.fillRect(0, H, S, H)
  x.save(); x.translate(S, 0); x.scale(-1, 1); scales(H, S, S * 0.5, S * 1.02, 26, 'rgba(26,30,42,.42)', 'rgba(255,255,255,.24)'); x.restore()
  // the two bars every one of them has
  for (const [u, w] of [[0.47, 22], [0.62, 26]]) for (let i = 0; i < 12; i++) { x.fillStyle = 'rgba(34,35,42,.92)'; x.beginPath(); x.ellipse(u * S + Math.sin(i * 0.5) * 10 - i * 1.5, H + (i + 0.5) * (H / 12), w * 0.55, H / 20, 0.1, 0, 7); x.fill() }
  // long feathers, one over the other
  for (let i = 0; i < 9; i++) { x.strokeStyle = 'rgba(16,17,22,.5)'; x.lineWidth = 2; x.beginPath(); x.moveTo(S * (0.66 + i * 0.01), H + (i + 0.5) * (H / 9)); x.quadraticCurveTo(S * 0.85, H + (i + 0.8) * (H / 9), S, H + H * 0.5); x.stroke(); x.strokeStyle = 'rgba(190,196,206,.2)'; x.lineWidth = 1; x.beginPath(); x.moveTo(S * (0.66 + i * 0.01), H + (i + 0.62) * (H / 9)); x.quadraticCurveTo(S * 0.85, H + (i + 0.9) * (H / 9), S, H + H * 0.5 + 2); x.stroke() }
  x.restore()
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
