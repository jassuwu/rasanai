import * as THREE from 'three/webgpu'
import { attribute, float, mix, positionLocal, smoothstep, texture, vec3 } from 'three/tsl'
import { clamp, lerp, random, smooth } from '@core/feel'

/** A house sparrow, 14 cm. Built from sections along its spine; colours are painted on by where they are on the body. */
export function sparrow(stain: THREE.Texture) {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group()
  root.add(body)
  body.add(head)
  // Section: along, up, half width, half height.
  const loft = (secs: number[][], cols = 18) => {
    const pos: number[] = [], idx: number[] = [], part: number[] = []
    const rows: number[][] = []
    for (let i = 0; i < secs.length - 1; i++) for (let k = 0; k < 5; k++) {
      const t = k / 5, a = secs[Math.max(0, i - 1)], b = secs[i], c = secs[i + 1], d = secs[Math.min(secs.length - 1, i + 2)]
      rows.push(b.map((_, n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t)))
    }
    rows.push(secs[secs.length - 1])
    rows.forEach((r, i) => { for (let j = 0; j <= cols; j++) { const a = (j / cols) * Math.PI * 2; pos.push(Math.sin(a) * Math.max(0.0002, r[2]), r[1] + Math.cos(a) * Math.max(0.0002, r[3]), -r[0]); part.push(i / (rows.length - 1), Math.cos(a), 0) } })
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; idx.push(a, a + 1, b, a + 1, b + 1, b) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(part, 3)); g.setIndex(idx); g.computeVertexNormals()
    return g
  }
  const part = attribute('part', 'vec3') as any
  const feathers = (stretch: number) => texture(stain, positionLocal.yz.mul(stretch)).a.mul(0.6).add(texture(stain, positionLocal.xz.mul(stretch * 0.6)).b.mul(0.4))
  // One material for all of it: each mesh carries the number of its paint, so a bird is one thing to compile and not seven.
  const paint = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide }), colours: any[] = []
  const cloth = (c: any) => colours.push(c) - 1
  const mesh = (g: THREE.BufferGeometry, k: number, to: THREE.Object3D) => {
    const n = g.attributes.position.count, p = g.attributes.part ?? new THREE.BufferAttribute(new Float32Array(n * 3), 3)
    for (let i = 0; i < n; i++) p.setZ(i, k)
    g.setAttribute('part', p); g.deleteAttribute('uv')
    const m = paint, x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; to.add(x); return x
  }

  const f = feathers(14)
  const belly = vec3(0.42, 0.38, 0.33), mantle = mix(vec3(0.2, 0.105, 0.05), vec3(0.045, 0.03, 0.02), smoothstep(0.5, 0.6, f)), rump = vec3(0.23, 0.2, 0.17)
  const over = smoothstep(-0.05, 0.4, part.y)
  const bib = smoothstep(0.6, 0.86, part.x).mul(smoothstep(-0.25, -0.75, part.y))
  mesh(loft([[-0.05, 0.047, 0.006, 0.005], [-0.036, 0.047, 0.014, 0.012], [-0.012, 0.0465, 0.0235, 0.0215], [0.014, 0.05, 0.0255, 0.0245], [0.034, 0.059, 0.021, 0.0215], [0.047, 0.068, 0.0145, 0.016], [0.054, 0.073, 0.009, 0.01]]),
    cloth(mix(mix(belly, mix(rump, mantle, smoothstep(0.15, 0.4, part.x)), over), vec3(0.016, 0.014, 0.012), bib).mul(f.mul(0.5).add(0.72))), body)
  // Head turns about the neck.
  head.position.set(0, 0.073, -0.049)
  const crown = smoothstep(0.45, 0.8, part.y), cheek = smoothstep(0.1, -0.35, part.y)
  const face = mix(mix(vec3(0.17, 0.075, 0.035), vec3(0.17, 0.16, 0.15), crown), mix(vec3(0.46, 0.43, 0.39), vec3(0.016, 0.014, 0.012), smoothstep(0.62, 0.8, part.x).mul(smoothstep(-0.2, -0.6, part.y))), cheek)
  mesh(loft([[-0.012, -0.006, 0.009, 0.01], [-0.004, 0.001, 0.0138, 0.0142], [0.006, 0.0045, 0.0142, 0.0142], [0.014, 0.0035, 0.0108, 0.0112], [0.0195, 0.0015, 0.0058, 0.0064], [0.0215, 0.001, 0.0035, 0.004]]), cloth(face.mul(f.mul(0.4).add(0.8))), head)
  const horn = cloth(vec3(0.0123, 0.0103, 0.0092))
  mesh(loft([[0.018, 0.0015, 0.0045, 0.0048], [0.024, 0.001, 0.0034, 0.0036], [0.0305, 0, 0.0004, 0.0005]], 10), horn, head)
  const eye = cloth(vec3(0.0021, 0.0015, 0.0012))
  for (const s of [-1, 1]) { const e = mesh(new THREE.SphereGeometry(0.0021, 14, 10), eye, head); e.position.set(s * 0.0112, 0.0052, -0.0125) }
  // Folded wings: a shell lying along each flank, barred white once and brown below.
  const bars = smoothstep(0.62, 0.66, part.x).mul(smoothstep(0.72, 0.68, part.x))
  const quill = smoothstep(0.35, 0.65, positionLocal.y.mul(420).add(positionLocal.z.mul(60)).fract())
  const wingCloth = cloth(mix(mix(vec3(0.035, 0.024, 0.017), vec3(0.21, 0.115, 0.06), quill.mul(0.75).add(smoothstep(0.66, 0.9, part.x).mul(0.4))), vec3(0.55, 0.52, 0.47), bars.mul(0.85)))
  const wings = [-1, 1].map((s) => {
    const w = new THREE.Group(); w.position.set(s * 0.016, 0.062, -0.027)
    mesh(loft([[-0.074, -0.022, 0.0008, 0.0022], [-0.05, -0.018, 0.0025, 0.0062], [-0.022, -0.0125, 0.0044, 0.0125], [-0.002, -0.0085, 0.005, 0.0125], [0.01, -0.007, 0.0028, 0.006]], 12), wingCloth, w)
    body.add(w)
    return w
  })
  // Open wings exist only while flying.
  const fan = wings.map((_, k) => {
    const s = k ? 1 : -1, g = new THREE.BufferGeometry(), pos: number[] = [], prt: number[] = [], idx: number[] = []
    for (let i = 0; i <= 10; i++) { const t = i / 10, x = s * t * 0.105, c = 0.05 * (1 - t * t * 0.55), z0 = -0.016 + t * t * 0.02; pos.push(x, Math.sin(t * 2.2) * 0.006, z0, x, 0, z0 + c); prt.push(1 - t, 1, 0, 1 - t, -1, 0); if (i < 10) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(prt, 3)); g.setIndex(idx); g.computeVertexNormals()
    const m = mesh(g, wingCloth, body); m.position.set(s * 0.013, 0.064, -0.02); m.visible = false
    return m
  })
  const tail = mesh(loft([[-0.112, 0.036, 0.011, 0.0012], [-0.085, 0.041, 0.0095, 0.0018], [-0.05, 0.047, 0.007, 0.004], [-0.036, 0.048, 0.006, 0.005]], 10), cloth(mix(vec3(0.05, 0.036, 0.027), vec3(0.14, 0.1, 0.07), quill.mul(0.5))), body)
  const shin = cloth(vec3(0.147, 0.058, 0.033))
  const legs = [-1, 1].map((s) => {
    const l = new THREE.Group(); l.position.set(s * 0.0095, 0, 0.0)
    const seg = (a: number[], b: number[], r: number) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = mesh(new THREE.CylinderGeometry(r * 0.8, r, A.distanceTo(B), 7), shin, l); m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()) }
    seg([0, 0.001, 0], [0, 0.021, 0.008], 0.0008); seg([0, 0.021, 0.008], [0, 0.034, -0.002], 0.0015)
    for (const [a, len] of [[0, 0.015], [0.52, 0.0125], [-0.52, 0.0125], [3.14, 0.011]]) seg([0, 0.001, 0], [Math.sin(a) * len, 0.0003, -Math.cos(a) * len], 0.0008)
    root.add(l)
    return l
  })
  const is = (k: number) => part.z.sub(k).abs().lessThan(0.5)
  paint.colorNode = colours.slice(1).reduce((c, x, i) => is(i + 1).select(x, c), colours[0])
  paint.roughnessNode = is(eye).select(float(0.06), is(horn).select(float(0.4), float(0.8)))
  root.visible = false

  const rnd = random('bird')
  let blink = 0, look = 0, lookTo = 0, nod = 0, nodTo = 0
  return {
    root,
    /** Little sudden looks, as birds do: still, then somewhere else. */
    idle(dt: number, peck = 0) {
      blink -= dt
      if (blink < 0) { blink = 0.25 + rnd() * 0.9; lookTo = (rnd() - 0.5) * 1.9; nodTo = (rnd() - 0.5) * 0.35 }
      const k = 1 - Math.exp(-dt * 32)
      look += (lookTo - look) * k; nod += (nodTo - nod) * k
      head.rotation.set(nod - peck * 0.9, look * (1 - peck), look * 0.16)
      body.rotation.x = -peck * 0.75
      tail.rotation.x = Math.max(0, Math.sin(blink * 21)) * 0.06
    },
    /** 0 standing .. 1 airborne. */
    fly(k: number, t: number) {
      for (const w of wings) w.visible = k < 0.5
      fan.forEach((w, i) => { w.visible = k >= 0.5; w.rotation.z = (i ? 1 : -1) * (Math.sin(t * 105) * 0.95 + 0.15) })
      for (const l of legs) l.rotation.x = k * 1.1
      body.rotation.x = -0.35 * k
    },
    /** A hop: crouch, spring, land. */
    hop(k: number) {
      const crouch = k < 0.18 ? k / 0.18 : k > 0.86 ? (1 - k) / 0.14 : 0
      body.position.y = -0.006 * smooth(crouch)
      body.rotation.x = lerp(0, -0.22, Math.sin(clamp((k - 0.1) / 0.9) * Math.PI))
      return Math.sin(clamp((k - 0.14) / 0.76) * Math.PI) * 0.024
    },
    legs,
  }
}
export type Sparrow = ReturnType<typeof sparrow>
