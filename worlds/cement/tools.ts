import * as THREE from 'three/webgpu'
import { bumpMap, float, mix, normalMap, positionLocal, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { hand, type Hand } from '@core/hand'
import { clamp, damp, drift, lerp, random, smooth, spring, spring3 } from '@core/feel'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'
import { picture } from '@core/picture'
import { arm } from './arm.ts'
import { SIZE, TOOL, softness, type Slab } from './field.ts'
import { FLAT, FLAT_ROLL, FLAT_TILT } from './hands.ts'
import { leafGeometry } from './make.ts'
import { Pen, turn, type Mark } from './strokes.ts'
import type { Stamps } from './stamps.ts'
import type { Weather } from './slab.ts'

export type Kind = 'stick' | 'finger' | 'coin' | 'leaf'
/** What the sound and the camera want to know, every frame. */
export interface Touch {
  /** mm/s through the concrete, mm deep, mm3/s moved */
  speed: number; depth: number; flow: number
  /** 0 above, 1 pressing but not through, 2 in */
  phase: 0 | 1 | 2
  force: number; soft: number; kind: Kind; palm: boolean
}
interface Events { bite(soft: number, kind: Kind): void; lift(depth: number, soft: number, kind: Kind, palm: boolean): void; touch(force: number, soft: number, kind: Kind): void; knock(size: number): void; take(kind: Kind): void; refuse(): void; begin(m: Mark): void; more(b: number[], from: number): void; end(m: Mark): void }

const mmX = (x: number) => (x + SIZE / 2000) * 1000
const toX = (mm: number) => mm / 1000 - SIZE / 2000

/** Resting places on yesterday's slab, along the edge of today's. */
const REST: Record<Kind, [number, number, number]> = { stick: [-0.2, 0, -0.86], coin: [0.1, 0, -0.84], leaf: [0.27, 0, -0.9], finger: [0, 0, 0] }
const LONG = 0.29
const MADE = { stick: TOOL.reed, finger: TOOL.touch, coin: TOOL.coin, leaf: TOOL.leaf } as const
const POSE = { stick: 'holdPen', coin: 'pinch', leaf: 'flat', finger: 'point' } as const
/** Seconds the hand stays off its own print: flat while it peels away, then pointing. */
const PEEL = 1.6
/** Where the end of the stick rests when nobody is writing, seen from the eye. */
const ASIDE = new THREE.Vector3(0.37, -0.31, -0.74)
/** Metres of stick between its end and the fingers. */
const HOLD = 0.082
/** The way the stick leaves the fingers, in the hand's own space. Measured against its skin (_study/web.ts): a line closer to the web goes through the hand. */
const REST_ON = new THREE.Vector3(-0.287, 0.927, 0.241).normalize()

export async function tools(st: Stage, p: Pointer, slab: Slab, stamps: Stamps, w: Weather, o: { stain: THREE.Texture; leafMat: THREE.Material; bark: { map: THREE.Texture; normalMap: THREE.Texture }; minute(): number; free(): boolean; sit(): number; steady(): number; bent: THREE.Camera; on: Events }) {
  const { scene, camera } = st
  const { on } = o
  const h: Hand = await hand({ side: 'right', skin: 'brown', sleeve: 'none' })
  h.elbow = new THREE.Vector3(0.4, 0.3, 1.2)
  h.pose('holdPen', 0)
  scene.add(h.root)
  const linen = await picture('/worlds/cement/linen-nor.webp')
  linen.wrapS = linen.wrapT = THREE.RepeatWrapping; linen.anisotropy = 8
  const shoulder = new THREE.Vector3(), shirt = arm(h, linen, '#8d887d')
  scene.add(shirt.mesh)

  // ----- the stick: a real twig, one end snapped
  const coat = uniform(0), coat2 = uniform(0)
  const stick = new THREE.Group()
  {
    const rnd = random('twig'), rows = 46, cols = 12, pos: number[] = [], t: number[] = [], idx: number[] = []
    for (let i = 0; i <= rows; i++) {
      const v = i / rows, y = v * LONG
      const knot = Math.exp(-(((v - 0.36) / 0.018) ** 2)) * 0.0011 + Math.exp(-(((v - 0.71) / 0.022) ** 2)) * 0.0014
      const r = lerp(0.0056, 0.0043, v) + knot + (rnd() - 0.5) * 0.0002
      const bx = Math.sin(v * 3.1 + 0.4) * 0.0035 * v + Math.sin(v * 9) * 0.0007 * v, bz = Math.sin(v * 4.4) * 0.0026 * v
      for (let j = 0; j <= cols; j++) {
        const a = (j / cols) * Math.PI * 2
        // Snapped, so the end is a slope of splinters.
        const end = i === 0 ? Math.max(0, Math.sin(a + 0.6)) * 0.0026 + (j % 3) * 0.0005 : 0
        const k = 1 + Math.sin(a * 3 + v * 7) * 0.05
        pos.push(bx + Math.cos(a) * r * k, y + end, bz + Math.sin(a) * r * k); t.push(j / cols, v * 3)
      }
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; idx.push(a, b, a + 1, a + 1, b, b + 1) }
    const caps = pos.length / 3
    pos.push(0, 0.0014, 0); t.push(0.5, 0)
    for (let j = 0; j < cols; j++) idx.push(caps, j, j + 1)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(idx); g.computeVertexNormals()
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide })
    const at = uv().mul(vec2(0.12, 0.3)), c = texture(o.bark.map, at).rgb, y = positionLocal.y
    const wet = smoothstep(coat.add(0.004), coat.sub(0.002), y.add(texture(o.stain, uv().mul(vec2(1, 0.7))).a.mul(0.008)))
    const pale = smoothstep(0.0032, 0.0005, y)
    m.colorNode = mix(mix(c.mul(vec3(2.5, 1.95, 1.4)).add(vec3(0.075, 0.055, 0.035)), vec3(0.56, 0.42, 0.26), pale), vec3(0.15, 0.143, 0.13), wet.mul(0.92))
    m.normalNode = normalMap(texture(o.bark.normalMap, at), vec2(float(1.6).sub(wet.mul(1.2))))
    m.roughnessNode = mix(0.86, 0.36, wet)
    const twig = new THREE.Mesh(g, m)
    twig.castShadow = twig.receiveShadow = true
    stick.add(twig)
  }
  scene.add(stick)

  // ----- a coin nobody will miss
  const coin = new THREE.Group()
  {
    const c = document.createElement('canvas'); c.width = c.height = 256
    const g = c.getContext('2d')!
    g.fillStyle = '#777'; g.fillRect(0, 0, 256, 256)
    g.strokeStyle = '#ddd'; g.lineWidth = 9; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.stroke()
    g.strokeStyle = '#bbb'; g.lineWidth = 4
    for (let i = 0; i < 26; i++) { const a = 2.2 + (i / 26) * 5; if (a % 6.28 > 1.1 && a % 6.28 < 2.0) continue; g.save(); g.translate(128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92); g.rotate(a + 0.7); g.beginPath(); g.ellipse(0, 0, 13, 5, 0, 0, 7); g.fillStyle = '#c4c4c4'; g.fill(); g.restore() }
    g.fillStyle = '#e4e4e4'; g.font = '600 118px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('1', 126, 134)
    const relief = new THREE.CanvasTexture(c)
    const prof: [number, number][] = [[0, 0.0009], [0.0143, 0.0009], [0.0146, 0.0012], [0.0156, 0.0012], [0.016, 0.0009], [0.016, -0.0009], [0.0156, -0.0012], [0.0146, -0.0012], [0.0143, -0.0009], [0, -0.0009]]
    const geo = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 72)
    const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0.7, roughness: 0.6 })
    const flat = geo.attributes.position, face = geo.attributes.uv
    for (let i = 0; i < face.count; i++) face.setXY(i, flat.getX(i) / 0.032 + 0.5, 0.5 - flat.getZ(i) / 0.032)
    const dirt = texture(o.stain, positionLocal.xz.mul(9)).g
    m.colorNode = mix(vec3(0.5, 0.33, 0.17), vec3(0.12, 0.075, 0.045), texture(relief, uv()).r.oneMinus().mul(0.7).add(dirt.sub(0.5)).clamp(0, 1))
    m.normalNode = bumpMap(texture(relief, uv()), float(0.7))
    m.roughnessNode = float(0.5).add(dirt.mul(0.35))
    const x = new THREE.Mesh(geo, m); x.castShadow = x.receiveShadow = true
    coin.add(x)
  }
  scene.add(coin)

  const leaf = new THREE.Mesh(leafGeometry(0.4, 5), o.leafMat.clone())
  ;(leaf.material as any).color = new THREE.Color('#b9702c')
  leaf.castShadow = leaf.receiveShadow = true
  scene.add(leaf)

  // ----- state
  let kind: Kind = 'stick', next: Kind | null = null, swap = 1
  let pen: Pen | null = null
  let depth = 0, force = 0, phase: 0 | 1 | 2 = 0, sent = 0
  let palm = false, palmT = 0, palmYaw = 0
  let stuck = 0, hoverT = 0, over = false, tapped = false
  const pos = new THREE.Vector2(0, 0), vel = new THREE.Vector2(), want = new THREE.Vector2(0.1, 0.2)
  const tip = new THREE.Vector3(0.12, 0.2, 0.4), hover = spring(0.05, 3.2, 0.12)
  const axis = spring3(new THREE.Vector3(0.34, 0.82, 0.44).normalize(), 4.6, 0.3)
  const show = spring(0, 1.5, 0.05)
  const touch: Touch = { speed: 0, depth: 0, flow: 0, phase: 0, force: 0, soft: 0.5, kind, palm: false }
  /** The way the pointer went since the button went down, in mm: the tip follows it round every corner, however far behind it is. */
  const way = new Float32Array(1024)
  /** 1 while the hand keeps away from the print it has just made, and how far it is out of the picture now. */
  let clear = 0, aside = 1
  let drawn = 1, first = 0, last = 0, since = 9, after = 9, asked = 9, peel = 0, roam = 0
  const add = (x: number, y: number) => {
    x = clamp(x, 6, SIZE - 6); y = clamp(y, 6, SIZE - 6)
    if (last > first && Math.hypot(x - way[last - 2], y - way[last - 1]) < 1.2) return
    if (last === way.length) { way.copyWithin(0, first); last -= first; first = 0; if (last > way.length - 2) return }
    way[last++] = x; way[last++] = y
  }
  const caster = new THREE.Raycaster(), spot = new THREE.Vector3(), press = new THREE.Vector2()
  const cast = (at: THREE.Vector2, from: THREE.Camera) => { caster.setFromCamera(at, from); return caster.ray.intersectPlane(plane, spot) }
  /** Where the pointer really is on the slab, without the smoothing: null when it is not over it. */
  const under = () => (cast(p.raw, camera) && inside(spot.x, spot.z) ? spot : null)
  /**
   * Only the pointer draws. While a line is being made the head may still be bending down to it, and that must not leave
   * a mark, so what the view does to the point under the pointer is taken off again: `off`, in mm. Until the head is down
   * the line is measured in the view that is coming, or letters begun early would come out big and crooked.
   */
  const view = () => (o.steady() > 0.6 ? camera : o.bent)
  const off = new THREE.Vector2(), seen = new THREE.Vector2(), stood = new THREE.Vector2()
  const anchor = (x: number, y: number) => { seen.copy(p.raw); if (!cast(seen, view())) return; stood.set(mmX(spot.x), mmX(spot.z)); off.set(x - stood.x, y - stood.y) }
  const trail = () => {
    if (!cast(p.raw, view())) return
    seen.copy(p.raw); stood.set(mmX(spot.x), mmX(spot.z))
    const x = stood.x + off.x, y = stood.y + off.y
    if (inside(toX(x), toX(y), 0)) add(x, y)
  }
  function hold() {
    if (!cast(seen, view())) return
    const x = mmX(spot.x), y = mmX(spot.z)
    // At the edge of the picture the view is pulled along on purpose, and there the line does go on.
    if (Math.max(Math.abs(p.at.x), Math.abs(p.at.y)) > 0.7 && o.steady() > 0.7 && phase === 2 && roam > 20) { stood.set(x, y); add(x + off.x, y + off.y); return }
    off.x -= x - stood.x; off.y -= y - stood.y
    stood.set(x, y)
  }
  p.on('move', () => { if (phase && p.down) trail() })
  p.on('up', () => { if (phase) trail() })
  /** Where on the screen the finger went in. The head may still be bending down, and that is not a stroke. */
  const held = new THREE.Vector2()
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3()
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), MW = new THREE.Matrix4(), ML = new THREE.Matrix4(), q = new THREE.Quaternion(), grip = new THREE.Vector3(), g1 = new THREE.Vector3(), g2 = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0), roll = new THREE.Quaternion()
  const axisNow = new THREE.Vector3(0, 1, 0)
  let dragged = 0

  const inside = (x: number, z: number, m = 0.012) => Math.abs(x) < SIZE / 2000 - m && Math.abs(z) < SIZE / 2000 - m

  function near(k: Kind) { const r = REST[k]; return Math.hypot(hit.x - r[0], hit.z - r[2]) }
  let meant = false
  const pressedAt = new THREE.Vector2()
  p.on('down', () => {
    meant = false
    if (!o.free()) return
    if (under()) { asked = 0; press.set(mmX(spot.x), mmX(spot.z)); anchor(press.x, press.y); return }
    if (!caster.ray.intersectPlane(plane, hit)) return
    anchor(mmX(hit.x), mmX(hit.z))
    // Yesterday's edge: whatever is lying there can be picked up, and an empty place takes back what you hold.
    let best: Kind | null = null
    for (const k of ['stick', 'coin', 'leaf'] as Kind[]) if (near(k) < 0.1 && (!best || near(k) < near(best))) best = k
    if (best) take(best === kind ? 'finger' : best)
    // From sitting back the wet slab is small. A press that misses it, but will be over it once the head is down, was meant for it, unless it is only a tap.
    else if (o.steady() < 0.3 && cast(p.raw, o.bent) && inside(spot.x, spot.z)) { meant = true; press.set(mmX(spot.x), mmX(spot.z)); pressedAt.copy(p.raw) }
  })
  function take(k: Kind) { if (k === kind || pen) return; next = k; swap = 0; on.take(k) }

  function limits(s: number) {
    // How far a firm push goes: soup lets the whole tip in, evening gives a scratch.
    const deep = { stick: 13.5, finger: 11, coin: 7.5, leaf: 2.6 }[kind]
    return { deep: palm ? 8.5 * s + 2.4 * Math.min(1, 6 * s) : deep * clamp(0.02 + 1.35 * s * (1.15 - 0.35 * s), 0, 1), gate: 0.12 + 0.7 * (1 - s) * (1 - s), rush: 5 + 16 * s }
  }

  function begin(minute: number) {
    pen = new Pen(slab, stamps, palm ? TOOL.hand : MADE[kind], minute, pos.x, pos.y, palm || kind === 'leaf' ? palmYaw : undefined)
    sent = 0
    on.begin(pen.mark)
  }
  function finish() {
    if (!pen) return
    const m = pen.end()
    on.more(pen.bytes, sent)
    on.end(m)
    pen = null
  }

  /** Let go before it gave: a mark all the same, as deep as the push had got. */
  function prick(minute: number, deep: number) {
    if (palm || !inside(toX(pos.x), toX(pos.y), 0.006)) return
    pos.set(clamp(press.x, 6, SIZE - 6), clamp(press.y, 6, SIZE - 6))
    begin(minute)
    const d = Math.max(0.5, deep * 0.4)
    if (kind === 'leaf') pen!.press(d); else { pen!.to(pos.x, pos.y, d * 0.6); pen!.to(pos.x, pos.y, d) }
    depth = d
    on.bite(touch.soft, kind)
  }
  /** A coin that is only tapped leaves the short cut of its edge. */
  function slit() {
    const c = Math.sin(coinDir) * 7, q = Math.cos(coinDir) * 7, { x, y } = pos
    pen!.to(x + c, y + q, depth * 0.55); pen!.to(x - c, y - q, depth * 0.55); pen!.to(x, y, depth)
  }

  /** Root offset that puts the flat hand's print where the stamp says it is. */
  const PRINT = new THREE.Vector3(-0.105 + 340 * 0.0003, 0, -0.205 + 372 * 0.0003)
  const laid = new THREE.Quaternion().setFromEuler(new THREE.Euler(-FLAT_TILT, 0, FLAT_ROLL))

  function tick(dt: number) {
    const minute = o.minute(), s = softness(minute)
    const ok = o.free()
    touch.soft = s
    touch.flow = 0
    show.target = ok ? 1 : 0
    show.step(dt)
    if (meant && !phase && p.down && (p.held > 0.22 || pressedAt.distanceTo(p.raw) > 0.02)) {
      meant = false; asked = 0
      seen.copy(pressedAt); stood.copy(press); off.set(0, 0)
    }
    const drawing = phase || p.down || asked < 0.4
    if (drawing) hold(); else off.set(0, 0)
    p.ray(drawing ? view() : camera).ray.intersectPlane(plane, hit)
    if (hit) want.set(clamp(hit.x + off.x / 1000, -1.1, 1.1), clamp(hit.z + off.y / 1000, -1.2, 0.95))
    over = inside(want.x, want.y)

    if (swap < 1) {
      swap = Math.min(1, swap + dt * 1.9)
      if (swap > 0.5 && next) {
        kind = next; next = null
        coat2.value = coat.value
        h.pose(POSE[kind], 0.35); peel = 0
      }
    }
    const L = limits(s)
    since += dt; asked += dt
    const can = ok && swap >= 1 && s > 0, held1 = p.down && over
    after = held1 ? 0 : after + dt
    // A tap is over before the tip has arrived, and a flick ends ahead of it: both are finished, not dropped.
    const behind = last > first ? Math.hypot(way[last - 2] - pos.x, way[last - 1] - pos.y) : 0
    const pressing = can && (held1 || (phase > 0 && (since < 0.24 || (after < 0.35 && behind > 2.5 && !palm))))
    const again = asked < 0.4 && can
    if ((!pressing || again) && phase) {
      if (phase === 1) prick(minute, L.deep)
      else {
        if (again && !palm && kind !== 'leaf') { for (; first < last; first += 2) pen!.to(way[first], way[first + 1], depth) }
        if (kind === 'coin' && roam < 4) slit()
        on.lift(depth, s, kind, palm); stuck = depth > 1 ? 0.05 + 0.09 * s : 0.02
      }
      finish()
      phase = 0; force = 0
      if (palm) { palm = false; palmT = 0; peel = PEEL; clear = 1; held.copy(p.raw) }
    }
    if ((again || (can && held1)) && !phase) {
      phase = 1; force = 0; depth = 0; since = 0; roam = 0; peel = 0; first = last = 0
      if (!again) press.set(mmX(want.x), mmX(want.y))
      asked = 9; clear = 0
      add(press.x, press.y)
      if (p.down) trail()
      h.pose(POSE[kind], 0.2)
      if (kind === 'leaf') { palmYaw = yawNow(want.x, want.y) }
      on.touch(p.pressure, s, kind)
    }

    // ----- sideways: a hand pulls on a spring, the concrete lets go only above its yield
    const tx = mmX(want.x), ty = mmX(want.y)
    let left = 0
    for (let i = first, x = pos.x, y = pos.y; i < last; i += 2) { left += Math.hypot(way[i] - x, way[i + 1] - y); x = way[i]; y = way[i + 1] }
    // Going to where it was pressed, before anything else.
    const there = Math.hypot(press.x - pos.x, press.y - pos.y)
    const n = Math.max(1, Math.ceil(dt * 240)), dh = dt / n
    let gone = 0
    for (let i = 0; i < n; i++) {
      let gx = tx, gy = ty
      if (phase === 1) { gx = press.x; gy = press.y } else if (phase === 2) {
        while (first < last - 2 && Math.hypot(way[first] - pos.x, way[first + 1] - pos.y) < 2.6) first += 2
        if (first < last) { gx = way[first]; gy = way[first + 1] }
      }
      const ex = gx - pos.x, ey = gy - pos.y, e = Math.hypot(ex, ey)
      if (phase === 2) {
        const hold = depth * (0.05 + 1.5 * (1 - s) ** 2.4) * (kind === 'coin' ? 0.5 : 1), moving = vel.length()
        const pull = Math.max(0, left - hold * (moving > 12 ? 0.55 : 1) * (p.down ? 1 : 0))
        // Heavy on purpose: the hand is ahead and the tip comes after it, through something thick.
        const v = palm || kind === 'leaf' ? 0 : Math.min(1700, pull * (15 + 13 * s) * (p.down ? 1 : 1.7) / (1 + depth * 0.03), e / dh)
        const k = 1 - Math.exp(-dh * 60)
        vel.x += ((e > 1e-4 ? ex / e : 0) * v - vel.x) * k; vel.y += ((e > 1e-4 ? ey / e : 0) * v - vel.y) * k
      } else {
        const v = e * (phase ? 45 : peel > PEEL - 0.4 ? 0 : 26), k = 1 - Math.exp(-dh * (phase ? 240 : 90))
        vel.x += ((e > 1e-4 ? ex / e : 0) * v - vel.x) * k; vel.y += ((e > 1e-4 ? ey / e : 0) * v - vel.y) * k
      }
      pos.x += vel.x * dh; pos.y += vel.y * dh
      const d = Math.hypot(vel.x, vel.y) * dh
      gone += d; left -= d
      if (phase) { pos.x = clamp(pos.x, 6, SIZE - 6); pos.y = clamp(pos.y, 6, SIZE - 6) }
    }
    const speed = gone / Math.max(dt, 1e-4)
    if (phase === 2) { roam += gone; dragged += gone }

    // ----- downward: it dents, it holds, it gives
    if (phase === 1) {
      if (there < 8 || since > 0.12) force += dt * (1.6 + Math.max(p.pressure, 0.5) * 3.2)
      w.dimple.value.set(pos.x, pos.y, Math.min(1.1, force / L.gate * 0.8) * (0.3 + s), kind === 'finger' ? 13 : kind === 'leaf' ? 26 : 9)
      if (force >= L.gate) {
        phase = 2
        w.dimple.value.z = 0
        w.shiver.value.set(pos.x, pos.y, 4, 0.35 * s * s)
        on.bite(s, kind)
        begin(minute)
        // It has been leaning on it, so it goes in with a small drop, not from rest.
        depth = Math.min(L.deep * 0.34, 3.2 * s + 0.15)
        pen!.to(pos.x, pos.y, depth)
        palmT = 0; held.copy(p.at)
      }
    } else if (phase === 2 && speed > 6 && !palm && kind !== 'leaf') {
      // Paste stands up in a small wave ahead of whatever is dragged through it.
      const v = Math.max(1, vel.length()), r = (kind === 'coin' ? 3 : kind === 'finger' ? 8 : 5.5) + 3
      w.dimple.value.set(pos.x + (vel.x / v) * r, pos.y + (vel.y / v) * r, damp(w.dimple.value.z, -Math.min(1.9, depth * 0.2) * clamp(speed / 120) * (0.45 + 0.75 * s), 14, dt), r + 0.5)
    } else w.dimple.value.z = damp(w.dimple.value.z, 0, phase === 2 ? 6 : 20, dt)
    if (w.shiver.value.w > 0.001) { w.shiver.value.z += dt * 420; w.shiver.value.w = damp(w.shiver.value.w, 0, 7, dt) } else w.shiver.value.w = 0

    if (phase === 2) {
      force = p.pressure
      // Going fast it planes up; leaning on it, it sinks.
      const deep = L.deep * (0.42 + 0.58 * clamp(p.pressure)) / (1 + speed / 1500)
      depth += (deep - depth) * (1 - Math.exp(-dt * L.rush * (deep > depth ? 0.55 : 0.9)))
      if (kind === 'finger' && !palm) {
        palmT = held.distanceTo(p.at) > 0.035 ? -9 : palmT + dt
        if (palmT > 0.62) {
          // Holding still: the whole hand comes down.
          finish()
          palm = true
          palmYaw = yawNow(toX(pos.x), toX(pos.y))
          h.pose(FLAT, 0.3)
          // It comes down round the finger that is already there.
          const [c1, s1] = turn(palmYaw)
          pos.x = clamp(pos.x + 39.9 * c1 - 73.7 * s1, 6, SIZE - 6); pos.y = clamp(pos.y + 39.9 * s1 + 73.7 * c1, 6, SIZE - 6)
          depth = 0
          palmT = -0.32
        }
      }
      if (palm) {
        palmT += dt
        if (palmT < 0) depth = 0
        else { if (!pen) { begin(minute); on.touch(1, s, kind) } depth = Math.min(depth, L.deep); if (pen!.press(depth)) touch.flow = pen!.player.moved / Math.max(dt, 1e-3) }
      } else if (kind === 'leaf') { if (pen!.press(depth)) touch.flow = pen!.player.moved / Math.max(dt, 1e-3) } else if (pen!.to(pos.x, pos.y, depth)) touch.flow = pen!.player.moved / Math.max(dt, 1e-3)
      if (pen) { on.more(pen.bytes, sent); sent = pen.bytes.length }
      if (kind === 'stick') coat.value = Math.max(coat.value, depth / 1000 * 1.1)
    } else { slab.settle(1); if (kind === 'stick') coat.value = damp(coat.value, Math.max(0.0, coat.value), 1, dt) }
    for (const k of slab.knocks) if (phase === 2) { on.knock(k.size); axis.velocity.x += (k.x - pos.x) * -0.02 * k.size; axis.velocity.z += (k.y - pos.y) * -0.02 * k.size }
    slab.knocks.length = 0
    if (!phase) palmT = 0

    touch.speed = phase === 2 ? speed : 0
    touch.depth = phase === 2 ? depth : 0
    touch.phase = phase; touch.force = force; touch.kind = kind; touch.palm = palm

    // ----- where the tool and hand are seen
    stuck -= dt
    const x = toX(pos.x), z = toX(pos.y)
    const surface = inside(x, z) ? slab.level(pos.x, pos.y) / 1000 : 0.01
    // After midnight there is nothing left to do to it but tap.
    const tap = p.down && ok && over && s <= 0
    if (tap && !tapped) on.touch(1, 0, kind)
    tapped = tap
    if (peel > 0) { const was = peel; peel -= dt; if (was > PEEL - 0.4 && peel <= PEEL - 0.4) h.pose('point', 0.5) }
    hover.target = phase || tap ? 0 : peel > 0 ? 0.16 : stuck > 0 ? -depth / 1000 * 0.4 : (over ? 0.017 : 0.035) + (1 - Math.min(1, show.value)) * 0.3 + Math.sin(swap * Math.PI) * 0.03
    hover.hz = phase ? 7 : peel > 0 ? 1.7 : stuck > 0 ? 9 : 2.6
    hover.step(dt)
    hoverT += dt
    const y = phase === 2 ? -depth / 1000 : phase === 1 ? surface - w.dimple.value.z / 1000 : Math.max(stuck > 0 ? -0.02 : surface + 0.002, surface + hover.value)
    if (phase) hover.value = y - surface
    tip.set(x, y, z)
    // An arm is only so long: what is out of reach is pointed at, not touched.
    drawn = damp(drawn, phase || peel > 0 || since < 0.5 ? 0 : 1, phase ? 14 : 3, dt)
    a.copy(tip).sub(shoulder)
    const far = a.length(), most = 0.95
    if (far > most) { a.multiplyScalar((most + 0.12 * (1 - Math.exp(-(far - most) * 3))) / far).add(shoulder); a.y = Math.max(a.y, y); tip.lerp(a, drawn) }
    // Sitting back to look, or with a fresh print to look at, the hand is at your side.
    if (clear && held.distanceTo(p.raw) > 0.05) clear = 0
    aside = damp(aside, phase || p.down || peel > PEEL - 0.45 ? 0 : Math.max(clear, smooth(o.sit(), 0.25, 0.9)), phase || p.down ? 26 : 5, dt)
    if (aside > 0.001) tip.lerp(a.copy(ASIDE).applyQuaternion(camera.quaternion).add(camera.position), smooth(aside))
    // The hand leads and the end of the stick trails; pressing stands it up.
    const lead = clamp((tx - pos.x) / 82, -0.6, 0.6), leadY = clamp((ty - pos.y) / 82, -0.6, 0.6)
    axis.target.set(0.56 + lead * 0.8, 0.74 + force * 0.08, 0.36 + leadY * 0.8).normalize()
    axis.step(dt)
    A.copy(axis.value)
    // Grit under the end of it, felt in the fingers: it follows the distance, not the clock.
    if (phase === 2 && !palm) { const g = 0.022 * clamp(speed / 160) * (1.25 - s); A.x += drift(dragged * 0.3, 5) * g; A.z += drift(dragged * 0.27, 6) * g }
    A.normalize()
    axisNow.copy(A)
    const cam = camera.position
    h.elbow!.set(cam.x + 0.4 + (tip.x - cam.x) * 0.2, 0.14, Math.max(cam.z - 0.04, tip.z + 0.36))

    if (kind === 'stick' || kind === 'coin') {
      const r = kind === 'stick' ? HOLD : 0.03
      grip.copy(tip).addScaledVector(A, r)
      // Pose the hand from the thing it holds: the line through its finger pads must be the line of the stick.
      h.root.updateWorldMatrix(true, false)
      h.root.worldToLocal(h.tip('index', g1)); h.root.worldToLocal(h.tip('thumb', g2))
      g1.add(g2).multiplyScalar(0.5)
      h.joint('index-finger-phalanx-proximal').getWorldPosition(g2); h.root.worldToLocal(g2)
      if (kind === 'stick') { a.copy(REST_ON); g1.x -= 0.003 } else a.copy(g2.add(b.set(0, 0.03, 0.03))).sub(g1).normalize()
      b.set(0, 0, 1).addScaledVector(a, -a.z).normalize(); c.crossVectors(a, b)
      ML.makeBasis(a, b, c)
      B.copy(h.elbow!).sub(grip); B.addScaledVector(A, -B.dot(A)).normalize(); C.crossVectors(A, B)
      MW.makeBasis(A, B, C)
      q.setFromRotationMatrix(MW.multiply(ML.transpose()))
      h.release()
      h.root.quaternion.copy(q)
      h.root.position.copy(grip).sub(g1.applyQuaternion(q))
    } else if (kind === 'finger' && !palm && peel <= PEEL - 0.4) {
      h.reach(tip, up, { tip: 'index', lag: phase ? 0.012 : 0.05, press: 0, pitch: 4 })
    } else {
      const heel = peel > 0 ? 0.45 * clamp((PEEL - peel) / 0.3) : 0
      const yaw = -((peel > 0 || (phase === 2 && (palm || kind === 'leaf')) ? palmYaw : yawNow(x, z)) / 256) * Math.PI * 2
      q.setFromAxisAngle(up, yaw)
      a.copy(PRINT)
      if (kind === 'leaf') a.set(0.004, 0, -0.182)
      a.negate().applyQuaternion(q)
      if (kind !== 'leaf') q.multiply(laid)
      // The heel of the hand comes away first and the fingertips last.
      if (peel > 0) q.multiply(roll.setFromAxisAngle(B.set(1, 0, 0), -heel))
      const lift = palm ? (palmT < 0 ? clamp(-palmT / 0.3) * 0.05 : 0) : Math.sin(heel) * 0.17
      A.set(tip.x + a.x, tip.y + (kind === 'leaf' ? 0.0415 : 0.0475) + lift, tip.z + a.z)
      h.place(A, q, phase === 2 ? 0.03 : 0.08)
    }
    h.update(dt)
    h.root.updateWorldMatrix(true, true)
    shoulder.set(0.33, -0.48, 0.14).applyQuaternion(camera.quaternion).add(cam)
    shirt.fit(shoulder)

    const inHand = (k: Kind) => kind === k && !(next && swap < 0.5 && next !== k && swap > 0.35)
    if (inHand('stick')) { stick.position.copy(tip); stick.quaternion.setFromUnitVectors(up, A.copy(axisNow)) } else rest(stick, 'stick')
    if (inHand('coin')) {
      // On its edge, rolling round to face along the line.
      const dir = vel.length() > 15 ? Math.atan2(vel.x, vel.y) : coinDir
      let d = dir - coinDir; d = Math.atan2(Math.sin(d * 2), Math.cos(d * 2)) / 2
      coinDir += d * (1 - Math.exp(-dt * 12))
      coin.position.copy(tip).addScaledVector(a.copy(axis.value).normalize(), 0.0156)
      B.set(Math.cos(coinDir), 0, -Math.sin(coinDir)); a.copy(axis.value).normalize(); B.addScaledVector(a, -B.dot(a)).normalize(); C.crossVectors(B, a)
      coin.quaternion.setFromRotationMatrix(MW.makeBasis(C, B, a.negate()).multiply(ML.identity()))
    } else rest(coin, 'coin')
    if (inHand('leaf')) {
      const yaw = -((phase === 2 ? palmYaw : yawNow(x, z)) / 256) * Math.PI * 2
      leaf.position.set(tip.x, tip.y + 0.0016 + (phase ? 0 : Math.sin(hoverT * 2) * 0.001), tip.z); leaf.rotation.set(phase ? 0 : 0.08, yaw, 0)
      leaf.scale.y = damp(leaf.scale.y, phase ? 0.12 : 0.7, 14, dt)
    } else { rest(leaf, 'leaf'); leaf.scale.y = 1 }
    h.root.visible = shirt.mesh.visible = show.value > 0.02
    if (!h.root.visible) { rest(stick, 'stick'); rest(coin, 'coin'); rest(leaf, 'leaf') }
    // What lies in reach stirs when the hand comes near, which is all the telling it needs.
    let close: Kind | null = null
    if (ok && !phase && !over) for (const k of ['stick', 'coin', 'leaf'] as Kind[]) if (near(k) < 0.1 && (!close || near(k) < near(close))) close = k
    for (const k of ['stick', 'coin', 'leaf'] as const) stir[k] = damp(stir[k], close === k ? 1 : 0, 9, dt)
    st.canvas.style.cursor = close ? 'pointer' : ok && over ? 'none' : ''
  }
  let coinDir = 0.6
  const stir = { stick: 0, coin: 0, leaf: 0 }
  function rest(m: THREE.Object3D, k: Kind) {
    const r = REST[k]
    if (k === 'stick') { m.position.set(r[0] - LONG / 2, 0.006, r[2] + 0.02); m.rotation.set(0.1, 0.25, -Math.PI / 2 + 0.012) }
    else if (k === 'coin') { m.position.set(r[0], 0.0022, r[2]); m.rotation.set(0.01, 0.9, 0.02) }
    else { m.position.set(r[0], 0.004, r[2]); m.rotation.set(0.04, 2.3, 0.02) }
    if (k !== 'finger') { m.position.y += stir[k] * 0.009; m.rotation.x += stir[k] * 0.22 }
  }
  /** Which way a flat hand lies: straight on from the shoulder. */
  function yawNow(x: number, z: number) {
    const cx = camera.position.x + 0.2, cz = camera.position.z + 0.12
    const t = Math.atan2(x - cx, -(z - cz))
    return Math.round((t / (Math.PI * 2)) * 256)
  }
  return { tick, touch, take, hand: h, tip, get kind() { return kind }, get over() { return over }, get busy() { return phase > 0 }, stick, coin, leaf, get slip() { return pos } }
}
export type Tools = Awaited<ReturnType<typeof tools>>
