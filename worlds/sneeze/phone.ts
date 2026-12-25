import * as THREE from 'three/webgpu'
import { texture, uniform, uv } from 'three/tsl'
import { damp, smooth } from '@core/feel'
import { plain } from './matter.ts'
import { TABLE_Y } from './room.ts'

/** Somebody's phone, face up, on eight kilos of oak. */
export const PHONE = new THREE.Vector3(-1.15, TABLE_Y + 0.005, -2.8)
export const BUZZ = [0, 0.95]
const LONG = 0.52

export function phone(scene: THREE.Scene) {
  const root = new THREE.Group()
  root.position.copy(PHONE)
  const c = document.createElement('canvas'); c.width = 256; c.height = 540
  const x = c.getContext('2d')!
  const g = x.createLinearGradient(0, 0, 0, 540); g.addColorStop(0, '#5f86c9'); g.addColorStop(1, '#a9c4ea')
  x.fillStyle = g; x.fillRect(0, 0, 256, 540)
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '600 64px Georgia, serif'; x.fillText('mum', 128, 170)
  x.beginPath(); x.arc(128, 270, 52, 0, 7); x.fillStyle = '#dfe9f8'; x.fill()
  for (const [X, col] of [[70, '#e04a3c'], [186, '#3fbf5a']] as const) { x.beginPath(); x.arc(X, 450, 34, 0, 7); x.fillStyle = col; x.fill() }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace
  const lit = uniform(0)
  const glass = new THREE.MeshBasicNodeMaterial()
  glass.colorNode = texture(map, uv()).rgb.mul(lit).add(0.004)
  const slab = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.009, 0.152), plain({ color: '#0d0d10', rough: 0.35 }))
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.144).rotateX(-Math.PI / 2).translate(0, 0.0049, 0), glass)
  slab.castShadow = slab.receiveShadow = true
  root.add(slab, screen); scene.add(root)
  const turn = -1.15
  root.rotation.y = turn
  let t = 99, crept = 0
  return {
    root,
    ring() { t = 0 },
    step(dt: number) {
      if (dt <= 0) return
      t += dt
      const on = BUZZ.some((b) => t >= b && t < b + LONG)
      lit.value = damp(lit.value, t < 1.78 ? 5 + (on ? 1.6 : 0) : 0, 34, dt)
      if (on) crept += dt
      else if (t > 6) crept = damp(crept, 0, 1, dt)
      // it walks across the table while it buzzes, the way they do
      const j = on ? 1 : 0
      root.position.set(PHONE.x + smooth(crept, 0, 1.1) * 0.035 + j * Math.sin(t * 311) * 0.0011, PHONE.y + j * Math.abs(Math.sin(t * 260)) * 0.0008, PHONE.z + j * Math.sin(t * 287) * 0.0011)
      root.rotation.y = turn + crept * 0.2 + j * Math.sin(t * 299) * 0.012
    },
  }
}
