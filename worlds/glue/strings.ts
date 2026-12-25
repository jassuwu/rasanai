// Threads of half-set glue that string from the film to the skin as it lifts, thin out, and let go.
import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, cross, float, mix, positionGeometry, smoothstep, uv, varying, vec3 } from 'three/tsl'
import type { Film, Skin } from './film'

const MAX = 420

export function makeStrings() {
  const vert = new Int32Array(MAX).fill(-1), len = new Float32Array(MAX), age = new Float32Array(MAX), off = new Float32Array(MAX * 4), wide = new Float32Array(MAX)
  const state = new Uint8Array(MAX)
  const A = new Float32Array(MAX * 4), B = new Float32Array(MAX * 4)
  const g = new THREE.InstancedBufferGeometry()
  const strip = new THREE.PlaneGeometry(1, 1, 1, 7)
  g.index = strip.index; g.attributes.position = strip.attributes.position; g.attributes.uv = strip.attributes.uv
  const a = new THREE.InstancedBufferAttribute(A, 4), b = new THREE.InstancedBufferAttribute(B, 4)
  a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('strandA', a); g.setAttribute('strandB', b)
  g.instanceCount = MAX
  const m = new THREE.MeshPhysicalNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.18, side: THREE.DoubleSide }) as any
  const p: any = attribute('strandA', 'vec4'), q: any = attribute('strandB', 'vec4')
  const t = positionGeometry.y.add(0.5)
  const along = q.xyz.sub(p.xyz), sag = vec3(0, -1, 0).mul(t.mul(t.oneMinus()).mul(q.w))
  const c = mix(p.xyz, q.xyz, t).add(sag)
  const side = cross(along.normalize(), cameraPosition.sub(c).normalize()).normalize()
  // Thick at both feet, drawn fine in the middle.
  const w = p.w.mul(mix(float(0.42), float(1.6), t.sub(0.5).abs().mul(2).pow(3)))
  m.positionNode = c.add(side.mul(positionGeometry.x).mul(w))
  const v: any = varying(p.w, 'vThread')
  m.colorNode = vec3(1, 0.97, 0.9)
  m.opacityNode = smoothstep(0.5, 0.1, uv().x.sub(0.5).abs()).mul(smoothstep(0, 0.00005, v)).mul(0.62)
  m.emissiveNode = vec3(1, 0.86, 0.62).mul(0.12)
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false; mesh.renderOrder = 30
  let next = 0, snapped = 0
  return {
    mesh, get snapped() { return snapped },
    add(f: Film, v: number, energy: number) {
      const n = Math.random() < 0.5 ? 1 : Math.random() < 0.5 * energy ? 2 : 0
      for (let k = 0; k < n; k++) {
        const i = next; next = (next + 1) % MAX
        vert[i] = v; state[i] = 1; age[i] = 0
        len[i] = 0.0007 + Math.random() ** 2.2 * 0.0048 * Math.min(1.6, energy)
        wide[i] = 0.00005 + Math.random() * 0.00009
        for (let d = 0; d < 4; d++) off[i * 4 + d] = (Math.random() - 0.5) * 0.0017
      }
      void f
    },
    update(dt: number, f: Film, s: Skin) {
      snapped = 0
      for (let i = 0; i < MAX; i++) {
        const v = vert[i], o = i * 4
        if (v < 0) { A[o + 3] = 0; continue }
        if (v >= f.n || f.bonded[v]) { vert[i] = -1; A[o + 3] = 0; continue }
        const r = f.root[v] * 3, j = v * 3
        const sx = s.p[r] + off[o], sy = s.p[r + 1], sz = s.p[r + 2] + off[o + 1]
        const fx = f.x[j] + off[o + 2], fy = f.x[j + 1], fz = f.x[j + 2] + off[o + 3]
        const L = Math.hypot(fx - sx, fy - sy, fz - sz)
        age[i] += dt
        if (state[i] === 1) {
          const k = L / len[i]
          A[o] = sx; A[o + 1] = sy; A[o + 2] = sz; B[o] = fx; B[o + 1] = fy; B[o + 2] = fz
          A[o + 3] = wide[i] / Math.max(0.6, Math.sqrt(k + 0.15)); B[o + 3] = Math.max(0, 0.5 - k) * 0.002
          if (k > 1) { state[i] = 2; age[i] = 0; snapped++; if (Math.random() < 0.5) state[i] = 3 }
          else if (age[i] > 5) vert[i] = -1
        } else {
          // It snaps back to whichever end was stronger.
          const k = Math.min(1, age[i] / 0.07)
          if (k >= 1) { vert[i] = -1; A[o + 3] = 0; continue }
          const e = (1 - k) * 0.55
          if (state[i] === 2) { A[o] = sx; A[o + 1] = sy; A[o + 2] = sz; B[o] = sx + (fx - sx) * e; B[o + 1] = sy + (fy - sy) * e; B[o + 2] = sz + (fz - sz) * e }
          else { A[o] = fx; A[o + 1] = fy; A[o + 2] = fz; B[o] = fx + (sx - fx) * e; B[o + 1] = fy + (sy - fy) * e; B[o + 2] = fz + (sz - fz) * e }
          A[o + 3] = wide[i] * (1 - k * 0.5); B[o + 3] = 0
        }
      }
      a.needsUpdate = b.needsUpdate = true
    },
  }
}
