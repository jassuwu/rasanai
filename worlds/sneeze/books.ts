import * as THREE from 'three/webgpu'
import { attribute, float, instancedBufferAttribute, mix, mx_noise_float, normalLocal, positionLocal, step, texture, uv, vec2, vec3, vertexColor } from 'three/tsl'
import { random } from '@core/feel'

const DESIGNS = 16
const CLOTH = ['#5a1f1b', '#6b2a20', '#2f3b2c', '#24344a', '#3b2a1e', '#7a5a34', '#8a7a58', '#4a1a26', '#1f2a2e', '#6e4a2a', '#54402c', '#a08a62', '#33261e', '#48533c', '#722f22', '#2b2430', '#b5a078', '#3a4450']

/** Sixteen spines on one sheet: r is gilding, g is a darker label, b is wear. */
function spines() {
  const c = document.createElement('canvas')
  c.width = 2048; c.height = 1024
  const x = c.getContext('2d')!
  const rnd = random(31)
  x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 1024)
  const words = ['STERNE', 'ESSAYS', 'VOL. II', 'HISTORY', 'LETTERS', 'POEMS', 'THE AIR', 'BOTANY', 'VOL. IV', 'SERMONS', 'TRAVELS', 'OPTICS', 'LAW', 'THE NOSE', 'BIRDS', 'VOL. I']
  for (let i = 0; i < DESIGNS; i++) {
    const X = i * 128
    x.save(); x.beginPath(); x.rect(X + 2, 0, 124, 1024); x.clip()
    x.globalCompositeOperation = 'lighter'
    const kind = i % 4
    const bar = (y: number, h: number, a = 1) => { x.fillStyle = `rgba(255,0,0,${a})`; x.fillRect(X, y, 128, h) }
    if (kind === 0) for (const y of [90, 250, 420, 590, 760, 920]) { bar(y, 5); bar(y + 14, 3, 0.8) }
    if (kind === 1) { bar(60, 8); bar(76, 3); bar(940, 8); bar(928, 3) }
    if (kind === 2) for (const y of [120, 150, 860, 890]) bar(y, 4)
    if (kind !== 1) { x.fillStyle = 'rgba(0,255,0,.9)'; x.fillRect(X, 268, 128, 138); bar(272, 3); bar(398, 3) }
    x.fillStyle = 'rgba(255,0,0,1)'
    x.textAlign = 'center'; x.textBaseline = 'middle'
    if (kind === 1 || kind === 2) {
      x.save(); x.translate(X + 64, 512); x.rotate(Math.PI / 2); x.font = '600 58px Georgia, serif'; x.fillText(words[i] + (i % 3 ? '' : '  &  ' + words[(i + 5) % 16]), 0, 4, 620); x.restore()
    } else { x.font = '600 36px Georgia, serif'; x.fillText(words[i], X + 64, 336, 108) }
    if (kind === 3) { x.lineWidth = 3; x.strokeStyle = 'rgba(255,0,0,.9)'; x.strokeRect(X + 16, 470, 96, 380); x.beginPath(); x.ellipse(X + 64, 660, 26, 60, 0, 0, 7); x.stroke() }
    x.restore()
  }
  x.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(0,0,255,${rnd() * 0.4})`; const y = rnd() < 0.5 ? rnd() * 60 : rnd() < 0.5 ? 1024 - rnd() * 60 : rnd() * 1024; x.fillRect(rnd() * 2048, y, 2 + rnd() * 10, 1 + rnd() * 8) }
  const t = new THREE.CanvasTexture(c)
  t.anisotropy = 8
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  return t
}

/** A unit book standing up, spine toward +z. Red channel of colour: 0 cloth, 1 paper. */
function bookGeometry() {
  const pos: number[] = [], nor: number[] = [], uvs: number[] = [], part: number[] = [], idx: number[] = []
  const quad = (a: number[][], n: number[][], u: number[][], p: number) => {
    const b = pos.length / 3
    a.forEach((v, i) => { pos.push(...v); nor.push(...n[i]); uvs.push(...u[i]); part.push(p) })
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
  }
  const seg = 6
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg - 0.5) * 2, a1 = ((i + 1) / seg - 0.5) * 2
    const X = (a: number) => a * 0.5, Z = (a: number) => 0.5 - 0.07 * a * a
    const N = (a: number) => { const v = new THREE.Vector3(a * 0.75, 0, 1).normalize(); return [v.x, 0, v.z] }
    quad([[X(a0), 0, Z(a0)], [X(a1), 0, Z(a1)], [X(a1), 1, Z(a1)], [X(a0), 1, Z(a0)]], [N(a0), N(a1), N(a1), N(a0)],
      [[i / seg, 0], [(i + 1) / seg, 0], [(i + 1) / seg, 1], [i / seg, 1]], 0)
  }
  const side = (x: number, s: number) => {
    const p = [[x, 0, -0.5], [x, 0, 0.43], [x, 1, 0.43], [x, 1, -0.5]]
    if (s < 0) quad([p[0], p[1], p[2], p[3]], Array(4).fill([-1, 0, 0]), [[2, 0], [2, 0], [2, 1], [2, 1]], 0)
    else quad([p[1], p[0], p[3], p[2]], Array(4).fill([1, 0, 0]), [[2, 0], [2, 0], [2, 1], [2, 1]], 0)
  }
  side(-0.5, -1); side(0.5, 1)
  // boards stand a little proud of the paper
  const cap = (y: number, s: number, t: number, p: number) => {
    const [a, b] = p ? [-0.42, 0.42] : [-0.5, 0.5]
    const v = [[a, y, 0.46], [b, y, 0.46], [b, y, -0.5 + t], [a, y, -0.5 + t]]
    quad(s > 0 ? v : [...v].reverse(), Array(4).fill([0, s, 0]), [[2, 0], [2, 0], [2, 0], [2, 0]], p)
  }
  cap(0.985, 1, 0.02, 1); cap(0.015, -1, 0.02, 1)
  for (const s of [-1, 1]) for (const [y, n] of [[1, 1], [0, -1]]) {
    const x0 = s * 0.42, x1 = s * 0.5
    const v = [[Math.min(x0, x1), y, 0.45], [Math.max(x0, x1), y, 0.45], [Math.max(x0, x1), y, -0.5], [Math.min(x0, x1), y, -0.5]]
    quad(n > 0 ? v : [...v].reverse(), Array(4).fill([0, n, 0]), [[2, 0], [2, 0], [2, 0], [2, 0]], 0)
  }
  quad([[0.42, 0.015, -0.48], [-0.42, 0.015, -0.48], [-0.42, 0.985, -0.48], [0.42, 0.985, -0.48]], Array(4).fill([0, 0, -1]), Array(4).fill([2, 0]), 1)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1))
  g.setIndex(idx)
  return g
}

export interface BookSpec { matrix: THREE.Matrix4; color: THREE.Color; design: number }

export function library(seed = 5) {
  const rnd = random(seed)
  const list: BookSpec[] = []
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), e = new THREE.Euler()
  const frame = new THREE.Matrix4()

  /** Fills one shelf. The run starts at x=0 and goes right; books face +z with spines on z=0. */
  function shelf(into: BookSpec[], where: THREE.Matrix4, width: number, height: number, fullness = 0.95) {
    let x = 0.006
    let left = 0
    let cloth = new THREE.Color(), design = 0, h = 0.2, t = 0.03, d = 0.16
    while (x < width - 0.02) {
      if (left <= 0) {
        // Books come in families: a set, then a stranger, then another set.
        left = rnd.chance(0.4) ? rnd.int(4, 14) : 1
        cloth = new THREE.Color(rnd.pick(CLOTH)).multiplyScalar(rnd.range(0.7, 1.25)); design = rnd.int(0, DESIGNS - 1)
        h = Math.min(height - 0.02, height * rnd.range(0.66, 0.96)); t = rnd.range(0.018, 0.055); d = rnd.range(0.13, 0.19)
        if (rnd.chance(1 - fullness)) { x += rnd.range(0.05, 0.22); left = 0; continue }
        if (rnd.chance(0.05) && x < width - 0.3) {
          const n = rnd.int(2, 5)
          let y = 0
          for (let i = 0; i < n; i++) {
            const tt = rnd.range(0.02, 0.045), hh = rnd.range(0.17, 0.24)
            if (y + tt > height - 0.03) break
            e.set(0, rnd.range(-0.12, 0.12), -Math.PI / 2)
            frame.compose(v.set(x, y + tt / 2, -0.09 + rnd.range(-0.01, 0.01)), q.setFromEuler(e), s.set(tt, hh, 0.16))
            into.push({ matrix: where.clone().multiply(frame), color: new THREE.Color(rnd.pick(CLOTH)), design: rnd.int(0, DESIGNS - 1) })
            y += tt
          }
          x += 0.26
          continue
        }
      }
      if (x + t > width) break
      const lean = left <= 1 && rnd.chance(0.12) ? rnd.range(0.08, 0.2) : rnd.range(-0.006, 0.006)
      const push = rnd.range(-0.014, 0.004)
      const hh = h * rnd.range(0.985, 1.01)
      e.set(0, rnd.range(-0.02, 0.02), lean)
      frame.compose(v.set(x + t / 2 + Math.max(0, Math.sin(lean) * hh), 0, push - d / 2), q.setFromEuler(e), s.set(t, hh, d))
      into.push({ matrix: where.clone().multiply(frame), color: cloth.clone().multiplyScalar(rnd.range(0.85, 1.12)), design })
      x += t + Math.max(0, Math.sin(lean) * hh) + 0.0015
      left--
    }
  }

  const geometry = bookGeometry()
  const map = spines()
  function material(design: any) {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.62, metalness: 0 })
    const part = attribute('part', 'float') as any
    const u = uv()
    const onSpine = step(u.x, 1.5)
    const ink = texture(map, vec2(u.x.add(design).div(DESIGNS), u.y)).mul(onSpine)
    const cloth = (vertexColorOrInstance() as any)
    const worn = mx_noise_float(positionLocal.mul(vec3(3, 9, 3)).add(design)).mul(0.16).add(0.95)
    const body = mix(cloth.mul(worn), cloth.mul(0.35), ink.g.mul(0.75))
    const rubbed = mix(body, vec3(0.42, 0.33, 0.23), ink.b.mul(0.5))
    const gilt = ink.r.mul(0.82)
    m.colorNode = mix(mix(rubbed, vec3(0.86, 0.62, 0.28), gilt), vec3(0.62, 0.52, 0.36), part)
    m.metalnessNode = gilt.mul(0.75)
    m.roughnessNode = mix(mix(float(0.58), 0.32, gilt), 0.9, part)
    return m
  }
  /** instanceColor reaches the shader by itself, so white here means "whatever the instance says". */
  const vertexColorOrInstance = () => vec3(1)

  function mesh(books: BookSpec[], shadow = false) {
    const design = new THREE.InstancedBufferAttribute(new Float32Array(books.map((b) => b.design)), 1)
    const m = new THREE.InstancedMesh(geometry, material(instancedBufferAttribute(design)), books.length)
    books.forEach((b, i) => { m.setMatrixAt(i, b.matrix); m.setColorAt(i, b.color) })
    m.castShadow = shadow
    m.receiveShadow = true
    m.frustumCulled = false
    return m
  }
  return { list, shelf, mesh, rnd }
}
void normalLocal; void vertexColor
