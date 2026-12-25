import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { spring } from '@core/feel'
import { turned } from './kit.ts'
import { plain, toned } from './matter.ts'
import { END } from './room.ts'

/** The clock over the door. It runs on the room's time, so when a sneeze stops the room, it stops too. */
export function wallClock(scene: THREE.Scene, brass: THREE.Material, wood: THREE.Material) {
  const root = new THREE.Group()
  root.position.set(0.12, 4.62, END + 0.04)
  scene.add(root)
  const R = 0.56
  const ring = new THREE.Mesh(toned(turned([[R + 0.02, 0], [R + 0.1, 0.012], [R + 0.115, 0.05], [R + 0.08, 0.085], [R + 0.03, 0.075], [R, 0.045]], 72, 4).rotateX(Math.PI / 2)), wood)
  const bezel = new THREE.Mesh(turned([[R + 0.03, 0.07], [R + 0.02, 0.085], [R - 0.004, 0.07], [R - 0.012, 0.045]], 72, 3).rotateX(Math.PI / 2), brass)
  const c = document.createElement('canvas'); c.width = c.height = 1024
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(512, 512, 60, 512, 512, 520)
  g.addColorStop(0, '#efe6cc'); g.addColorStop(0.8, '#e6dabb'); g.addColorStop(1, '#c9b88f')
  x.fillStyle = g; x.fillRect(0, 0, 1024, 1024)
  x.translate(512, 512); x.fillStyle = '#1d1712'
  for (let i = 0; i < 60; i++) { x.save(); x.rotate((i / 60) * Math.PI * 2); x.fillRect(i % 5 ? -2 : -5, -478, i % 5 ? 4 : 10, i % 5 ? 22 : 34); x.restore() }
  x.lineWidth = 3; x.strokeStyle = '#1d1712'; x.beginPath(); x.arc(0, 0, 480, 0, 7); x.stroke(); x.beginPath(); x.arc(0, 0, 454, 0, 7); x.stroke()
  x.font = '600 96px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'
  ;['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => { x.save(); x.rotate((i / 12) * Math.PI * 2); x.translate(0, -384); x.scale(0.8, 1); x.fillText(n, 0, 0); x.restore() })
  x.font = 'italic 30px Georgia, serif'; x.fillText('Gillett & Sons', 0, -170); x.font = '22px Georgia, serif'; x.fillText('CROYDON', 0, -134)
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8
  const face = new THREE.Mesh(new THREE.CircleGeometry(R, 64).translate(0, 0, 0.035), plain({ map, rough: 0.3 }))
  const black = plain({ color: '#15110e', rough: 0.5 })
  const hand = (len: number, w: number, z: number, tail: number) => {
    const s = new THREE.Shape()
    s.moveTo(-w * 0.4, -tail); s.lineTo(w * 0.4, -tail); s.lineTo(w, len * 0.62); s.lineTo(0, len); s.lineTo(-w, len * 0.62); s.closePath()
    const m = new THREE.Mesh(mergeGeometries([new THREE.ShapeGeometry(s), new THREE.CircleGeometry(w * 1.7, 20)])!, black)
    m.position.z = z
    root.add(m)
    return m
  }
  const hour = hand(0.3, 0.021, 0.05, 0.07), minute = hand(0.46, 0.015, 0.056, 0.09), second = hand(0.48, 0.005, 0.062, 0.14)
  root.add(ring, bezel, face)
  root.traverse((o) => { o.castShadow = false; o.receiveShadow = true })
  const kick = spring(0, 7, 0.45)
  // ten to four on a winter afternoon
  let t = 15 * 3600 + 47 * 60 + 12.4
  let beat = Math.floor(t)
  return {
    root,
    onTick: (_n: number) => {},
    step(dt: number) {
      t += dt
      const n = Math.floor(t)
      if (n !== beat) { beat = n; kick.target = (n % 60) * 6 + (kick.target > 300 && n % 60 === 0 ? 360 : 0); this.onTick(n) }
      if (kick.target >= 360) { kick.target -= 360; kick.value -= 360 }
      kick.step(dt)
      second.rotation.z = -(kick.value * Math.PI) / 180
      minute.rotation.z = -((t / 3600) % 1) * Math.PI * 2
      hour.rotation.z = -((t / 43200) % 1) * Math.PI * 2
    },
  }
}
