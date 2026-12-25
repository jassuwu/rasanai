import * as THREE from 'three/webgpu'
import {
  Fn, If, abs, attributeArray, cross, dot, faceDirection, float, hash, instanceIndex, instancedArray, length, max, min, mix, mx_noise_float, normalize, positionGeometry, positionWorld, sign, sin, smoothstep, step, texture, transformNormalToView, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl'
import { random } from '@core/feel'
import { air, wind } from './air.ts'
import { motion } from './motion.ts'
import { BACK, END, LEFT, TABLES, TABLE_W, TABLE_Y, TOP } from './room.ts'
import { SUN, WALL, oldGlass, sun, sunMask } from './sun.ts'

const W = 0.205, H = 0.29

/** Eight different things somebody might have been reading. */
function atlas() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 1448
  const x = c.getContext('2d')!
  const rnd = random(61)
  const words = 'of the and air in a which from that room light said with had not upon paper their very nose who was it but long small when into then every still wind great little down over again quiet some more hand came where'.split(' ')
  for (let i = 0; i < 8; i++) {
    x.save(); x.translate((i % 4) * 512, Math.floor(i / 4) * 724)
    x.beginPath(); x.rect(0, 0, 512, 724); x.clip()
    x.fillStyle = ['#ece4cf', '#f1ece0', '#e6dab9', '#efe9da', '#f3f0e8', '#e9dfc4', '#ede6d2', '#e2d5b0'][i]; x.fillRect(0, 0, 512, 724)
    x.fillStyle = x.strokeStyle = i === 3 ? 'rgba(38,44,84,.8)' : 'rgba(34,27,22,.82)'
    if (i === 3) {
      // somebody's own notes
      x.font = 'italic 24px "Snell Roundhand", "Apple Chancery", cursive'
      for (let y = 70; y < 660; y += 33) { let X = 44 + rnd.range(0, 14); const to = rnd.chance(0.2) ? 260 : 460; while (X < to) { const w = rnd.pick(words); x.save(); x.translate(X, y + rnd.range(-2, 2)); x.rotate(rnd.range(-0.03, 0.02)); x.fillText(w, 0, 0); x.restore(); X += x.measureText(w).width + 8 } }
    } else if (i === 6) {
      x.lineWidth = 1.6
      for (let k = 0; k < 9; k++) { x.beginPath(); x.ellipse(256, 250, 40 + k * 18, 24 + k * 15, 0.2, 0, 7); x.stroke() }
      x.font = '17px Georgia, serif'; for (let y = 480; y < 660; y += 24) { let X = 60; while (X < 440) { const w = rnd.pick(words); x.fillText(w, X, y); X += x.measureText(w).width + 6 } }
    } else if (i === 7) {
      x.lineWidth = 1; for (let y = 60; y < 690; y += 26) { x.beginPath(); x.moveTo(36, y); x.lineTo(476, y); x.stroke() }
      for (const X of [36, 130, 270, 380, 476]) { x.beginPath(); x.moveTo(X, 60); x.lineTo(X, 684); x.stroke() }
      x.font = '15px Georgia, serif'; for (let y = 79; y < 640; y += 26) for (const X of [42, 138, 278, 388]) if (rnd.chance(0.8)) x.fillText(X === 138 ? rnd.pick(words) + ' ' + rnd.pick(words) : String(rnd.int(3, 989)), X, y)
    } else {
      const cols = i % 2 ? 2 : 1
      x.font = `${i === 1 ? 15 : 18}px Georgia, serif`
      const lead = i === 1 ? 20 : 25
      for (let q = 0; q < cols; q++) { const x0 = 48 + q * 216, x1 = cols === 1 ? 464 : x0 + 200; for (let y = 76; y < 670; y += lead) { if (rnd.chance(0.06)) continue; let X = x0 + (rnd.chance(0.12) ? 22 : 0); for (;;) { const w = rnd.pick(words), ww = x.measureText(w).width; if (X + ww > x1) break; x.fillText(w, X, y); X += ww + 5 } } }
    }
    x.restore()
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}

const turn = /*@__PURE__*/ Fn(([q, v]: any[]) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2)))

export interface Paper {
  mesh: THREE.InstancedMesh
  /** sheets that can be seen before anything has happened */
  calm: number
  go(): void
  /** Somebody coughed: only what lies about on the tables moves, and only for a moment. */
  stir(): void
  step(dt: number): void
  /** Runs the kernel once with no time in it. */
  warm(): void
  running: boolean
  /** how much of the sun comes through a sheet, and how much of the room's own light reaches it */
  through: { value: number }; shade: { value: number }
}

export function paper(scene: THREE.Scene, renderer: THREE.WebGPURenderer, hidden = 5200): Paper {
  const rnd = random(23)
  // --- where every sheet starts
  const at: number[] = [], rot: number[] = [], spare: number[] = []
  const q = new THREE.Quaternion(), e = new THREE.Euler()
  const put = (x: number, y: number, z: number, ry: number, grip: number, tilt = 0) => {
    at.push(x, y, z, 0); q.setFromEuler(e.set(tilt, ry, rnd.range(-0.01, 0.01), 'YXZ')); rot.push(q.x, q.y, q.z, q.w); spare.push(0, 0, 0, grip)
  }
  const pile = (x: number, z: number, y: number, n: number, ry: number, mess: number) => {
    for (let i = 0; i < n; i++) { const m = i > n - 5 ? mess * 3 : mess; put(x + rnd.range(-m, m), y + 0.0008 + i * 0.00062, z + rnd.range(-m, m), ry + rnd.range(-m, m) * 7, 1.5 + (n - i) * 0.16) }
  }
  const T = TABLES
  pile(-1.02, -0.62, TABLE_Y, 22, 0.35, 0.006)
  pile(-0.16, -1.0, TABLE_Y, 34, -0.18, 0.004)
  for (const [x, z, r] of [[-0.95, -1.28, 1.9], [-0.33, -0.7, -0.4], [-0.28, -2.75, 0.5], [-0.86, -3.05, 1.4], [-0.4, -4.4, 1.6]]) put(x, TABLE_Y + 0.0012, z, r, 1.2)
  for (const [t, x, z, n] of [[0, -0.42, -1.9, 26], [0, 0.42, -2.6, 40], [0, -0.45, -3.9, 30], [0, 0.4, -4.7, 24], [1, -0.4, -1.1, 34], [1, 0.38, -2.4, 26], [1, -0.4, -3.6, 40], [2, 0.42, -1.2, 36], [2, 0.38, -3.4, 28], [2, -0.4, -4.6, 30]]) pile(T[t].x + x, T[t].z0 + z, TABLE_Y, n, rnd.range(-0.4, 0.4) + Math.PI / 2, 0.005)
  for (let i = 0; i < 26; i++) { const t = T[i % 3]; put(t.x + rnd.range(-0.55, 0.55), TABLE_Y + 0.0012 + (i % 5) * 0.0004, t.z0 - rnd.range(1.2, 5.6), rnd.range(0, 6.28), 1.2) }
  for (const x of [-0.75, -0.3, 0.75]) pile(x, -12.3, 1.1455, 44, rnd.range(-0.2, 0.2), 0.004)
  for (const [x, z] of [[-1.7, -1.6], [1.0, -4.4], [0.9, -2.1]]) put(x, 0.0025, z, rnd.range(0, 6), 1.4)
  const calm = at.length / 4
  // the rest are inside the books until somebody blows them out
  for (let i = 0; i < hidden; i++) {
    const k = rnd()
    if (k < 0.34) put(LEFT + 0.3, rnd.range(0.4, 4.0), rnd.range(-14, 0.6), Math.PI / 2, 3 + rnd.range(0, 3), Math.PI / 2)
    else if (k < 0.52) put(WALL - 0.3, rnd.range(0.4, 2.3), rnd.range(-14.4, 0.4), Math.PI / 2, 3 + rnd.range(0, 3), Math.PI / 2)
    else if (k < 0.68) { const s = rnd.chance(0.5); put(s ? rnd.range(LEFT + 0.6, -1.7) : rnd.range(1.5, 4.5), rnd.range(0.4, 3.7), END + 0.3, 0, 3 + rnd.range(0, 3), Math.PI / 2) }
    else if (k < 0.82) put(rnd.range(-4.8, -3.4), rnd.range(0.4, 2.1), -11.4, 0, 3, Math.PI / 2)
    else { const t = T[rnd.int(0, 2)]; put(t.x + rnd.range(-0.6, 0.6), TABLE_Y - 0.03, rnd.range(t.z1 + 0.2, t.z0 - 0.5), rnd.range(0, 6), 1.4 + rnd.range(0, 2)) }
  }
  const total = at.length / 4

  const P = attributeArray(new Float32Array(at), 'vec4'), Q = attributeArray(new Float32Array(rot), 'vec4')
  const V = instancedArray(new Float32Array(spare), 'vec4'), O = instancedArray(total, 'vec4'), B = attributeArray(new Float32Array(at), 'vec4')
  const dt = uniform(0), first = uniform(1)

  const step1 = Fn(() => {
    const i = instanceIndex
    const p = P.element(i).toVar(), v = V.element(i).toVar(), r = Q.element(i).toVar(), o = O.element(i).toVar()
    If(first.greaterThan(0.5), () => { B.element(i).assign(p) })
    const w = wind(p.xyz)
    const h1 = hash(i), h2 = hash(i.add(9001)), h3 = hash(i.add(20011))
    // p.w: 0 asleep where it was left, 1 in the air, 2 lying down again
    const push = length(w.blast)
    If(p.w.notEqual(1).and(push.greaterThan(v.w)), () => {
      p.w.assign(1)
      const inside = p.x.lessThan(LEFT + 0.32).or(p.x.greaterThan(WALL - 0.32)).or(p.z.lessThan(END + 0.32)).or(p.z.lessThan(-11.35).and(p.x.lessThan(-3)).and(p.y.lessThan(2.2)))
      const face = p.x.lessThan(LEFT + 0.32).select(vec3(1, 0, 0), p.x.greaterThan(WALL - 0.32).select(vec3(-1, 0, 0), vec3(0, 0, 1)))
      // shelves cough their pages back into the room, tables let theirs go straight up
      v.xyz.assign(inside.select(face.mul(h1.mul(5).add(1.5)).add(vec3(h2.sub(0.5).mul(2), h3.mul(4).add(0.6), h1.sub(0.5).mul(2))), vec3(h1.sub(0.5).mul(1.4), h2.mul(3).add(0.6), h3.sub(0.7).mul(2)).add(w.blast.mul(0.22))))
      p.xyz.addAssign(inside.select(face.mul(0.12), vec3(0, 0.004, 0)))
      o.xyz.assign(vec3(h2.sub(0.5), h3.sub(0.5), h1.sub(0.5)).mul(inside.select(float(11), float(7))))
    })
    If(p.w.equal(1), () => {
      const wander = w.swirl.mul(air.churn).mul(mix(float(0.5), 1.15, h2))
      const wv = w.blast.mul(0.8).add(wander).add(vec3(0, air.churn.mul(0.85).mul(sin(p.x.mul(1.3).add(p.z.mul(0.7)).add(air.time.mul(0.3))).mul(0.5).add(0.5)), 0))
      const n = turn(r, vec3(0, 1, 0)).toVar()
      const rel = v.xyz.sub(wv).toVar()
      const vn = dot(rel, n)
      const along = rel.sub(n.mul(vn)).toVar()
      const face = n.mul(vn.negate().mul(abs(vn).mul(13).add(1.1))).toVar()
      const cap = length(face).max(1e-4)
      face.mulAssign(min(cap, 160).div(cap))
      v.xyz.addAssign(face.sub(along.mul(0.55)).add(vec3(0, -9.81, 0)).mul(dt))
      // The air pushes ahead of the middle of a sheet, which is the whole reason paper cannot fall straight.
      const speed = length(rel)
      const lead = along.div(speed.add(0.15)).mul(0.052)
      const torque = cross(lead, face).mul(mix(float(60), 120, h1))
      const gust = vec3(mx_noise_float(p.xyz.mul(2.1).add(air.time)), mx_noise_float(p.zxy.mul(2.3).sub(air.time)), mx_noise_float(p.yzx.mul(1.9))).mul(air.churn.mul(9).add(push.mul(5)).min(40))
      o.xyz.addAssign(torque.add(gust).mul(dt))
      o.xyz.mulAssign(float(-1).mul(speed.mul(1.1).add(0.8)).mul(dt).exp())
      const spin = length(o.xyz).max(1e-4)
      o.xyz.mulAssign(min(spin, 16).div(spin))
      const dq = vec4(o.xyz.mul(dt.mul(0.5)), 0)
      r.assign(normalize(r.add(vec4(dq.xyz.mul(r.w).add(cross(dq.xyz, r.xyz)), dot(dq.xyz, r.xyz).negate()))))
      const was = p.y
      p.xyz.addAssign(v.xyz.mul(dt))
      o.w.assign(mix(o.w, vn.mul(-0.42).add(sin(air.time.mul(h2.mul(5).add(6)).add(h1.mul(40))).mul(speed.min(3)).mul(0.12)).clamp(-1.2, 1.2), float(1).sub(dt.mul(-9).exp())))

      // the room it may not leave
      const lo = vec3(LEFT + 0.42, 0, END + 0.42), hi = vec3(WALL - 0.42, TOP - 0.45, BACK - 0.2)
      v.x.assign(p.x.lessThan(lo.x).or(p.x.greaterThan(hi.x)).select(v.x.mul(-0.3), v.x))
      v.z.assign(p.z.lessThan(lo.z).or(p.z.greaterThan(hi.z)).select(v.z.mul(-0.3), v.z))
      v.y.assign(p.y.greaterThan(hi.y).select(min(v.y, -0.1), v.y))
      p.xyz.assign(vec3(p.x.clamp(lo.x, hi.x), min(p.y, hi.y), p.z.clamp(lo.z, hi.z)))
      // it goes round the head rather than through it
      const near = p.xyz.sub(air.nose), rn = length(near)
      If(rn.lessThan(0.27), () => { p.xyz.assign(air.nose.add(near.div(rn.max(0.01)).mul(0.27))); v.xyz.addAssign(near.div(rn.max(0.01)).mul(0.8)) })

      const ground = float(0.003).add(h3.mul(0.004)).toVar()
      for (const t of TABLES) ground.assign(abs(p.x.sub(t.x)).lessThan(TABLE_W / 2 + 0.03).and(p.z.lessThan(t.z0 + 0.03)).and(p.z.greaterThan(t.z1 - 0.03)).and(was.greaterThan(TABLE_Y - 0.02)).select(float(TABLE_Y + 0.001).add(h3.mul(0.004)), ground))
      If(p.y.lessThan(ground), () => {
        p.y.assign(ground)
        const up = vec3(0, sign(n.y.add(1e-4)), 0)
        // it lies down, sliding a little on the air trapped under it
        const fix = cross(n, up)
        const dr = vec4(fix.mul(dt.mul(4.5)), 0)
        r.assign(normalize(r.add(vec4(dr.xyz.mul(r.w).add(cross(dr.xyz, r.xyz)), dot(dr.xyz, r.xyz).negate()))))
        v.y.assign(max(v.y, 0).mul(0.2))
        v.xz.mulAssign(dt.mul(mix(float(2.2), 7, abs(n.y))).negate().exp())
        o.xyz.mulAssign(dt.mul(-14).exp())
        o.w.mulAssign(dt.mul(-5).exp())
        If(abs(n.y).greaterThan(0.9995).and(length(v.xz).lessThan(0.02)), () => { p.w.assign(2); v.assign(vec4(0, 0, 0, h1.mul(1.4).add(1.1))); o.assign(vec4(0, 0, 0, o.w)) })
      })
    })
    P.element(i).assign(p); V.element(i).assign(v); Q.element(i).assign(r); O.element(i).assign(o)
  })().compute(total)

  // --- the sheet itself
  const g = new THREE.PlaneGeometry(W, H, 4, 5).rotateX(-Math.PI / 2)
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.84, side: THREE.DoubleSide })
  const seed = hash(instanceIndex), glow = uniform(0.34), shade = uniform(1)
  const shape = (k: any) => {
    const pp = positionGeometry
    const curl = k.w.add(seed.sub(0.5).mul(0.05))
    const u = pp.x.div(W / 2), t = pp.z.div(H / 2)
    const diag = u.mul(0.6).add(t.mul(0.8))
    const y = diag.mul(diag).mul(curl).mul(0.05).add(t.mul(t).mul(t).mul(curl.mul(sin(seed.mul(60)))).mul(0.018))
    const slope: any = diag.mul(2 * 0.05).mul(curl)
    const n: any = (vec3 as any)(slope.mul(0.6).div(W / 2).negate(), 1, slope.mul(0.8).div(H / 2).negate())
    return { p: (vec3 as any)(pp.x, y, pp.z), n: n.normalize() }
  }
  const s = shape(O.element(instanceIndex))
  // what is still inside a book is not there to be seen
  const out: any = P.element(instanceIndex).w.greaterThan(0.5).or(instanceIndex.lessThan(calm)).select(float(1), float(0))
  const here = turn(Q.element(instanceIndex), s.p.mul(out)).add(P.element(instanceIndex).xyz)
  const was = turn(Q.element(instanceIndex), s.p.mul(out)).add(B.element(instanceIndex).xyz)
  m.positionNode = here
  m.castShadowPositionNode = here
  const nv: any = varying(transformNormalToView(turn(Q.element(instanceIndex), s.n)))
  m.normalNode = normalize(nv).mul(faceDirection)
  m.mrtNode = motion(here, was)
  const kind = varying(hash(instanceIndex.add(311)).mul(8).floor())
  const at2 = uv().mul(vec2(1 / 4, 1 / 2)).mul(0.99).add(vec2(kind.mod(4).mul(0.25), step(3.5, kind).mul(0.5))).add(0.001)
  const map = texture(atlas(), at2).rgb
  const tone = varying(hash(instanceIndex.add(12)).mul(0.16).add(0.86))
  m.colorNode = map.mul(tone)
  const nw: any = varying(turn(Q.element(instanceIndex), s.n))
  const through = max(dot(normalize(nw).mul(faceDirection), vec3(SUN.x, SUN.y, SUN.z)).negate(), 0)
  m.emissiveNode = vec3(1, 0.76, 0.47).mul(map).mul(through).mul(sunMask(positionWorld, 0)).mul(oldGlass(positionWorld)).mul(sun.power).mul(glow.div(Math.PI))
  m.aoNode = shade
  const mesh = new THREE.InstancedMesh(g, m, total)
  mesh.instanceMatrix.needsUpdate = false
  const id = new THREE.Matrix4(); for (let i = 0; i < total; i++) mesh.setMatrixAt(i, id)
  mesh.count = calm
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  scene.add(mesh)

  let brief = 0, used = false, aloft = 0
  const o: Paper = {
    mesh, calm, running: false, through: glow, shade,
    go() {
      // the second time it is all on the floor already. in the one frame nobody could see, it goes back to where it was
      if (used) for (const b of [P, Q, V, O, B]) (b as any).value.needsUpdate = true
      used = true; o.running = true; brief = 0; aloft = 0; mesh.castShadow = true; mesh.count = total; glow.value = 0.75; shade.value = 0.35
    },
    stir() { if (o.running) return; used = true; o.running = true; brief = 7 },
    warm() { dt.value = 0; first.value = 1; renderer.compute(step1) },
    step(d) {
      if (!o.running) return
      if (brief > 0) { brief -= d; if (brief <= 0) { o.running = false; return } }
      // once they lie still they are only paper again
      if (!brief) {
        shade.value += (0.8 - shade.value) * d * 0.04
        // by now the last of them has been down for a while, and flat paper on a floor has no shadow anybody could find
        if ((aloft += d) > 70) { o.running = false; shade.value = 0.8; mesh.castShadow = false; o.warm(); return }
      }
      const n = d > 1 / 50 ? 3 : 2
      dt.value = Math.min(d, 0.05) / n
      for (let i = 0; i < n; i++) { first.value = i ? 0 : 1; renderer.compute(step1) }
    },
  }
  return o
}
void vec4; void smoothstep; void length
