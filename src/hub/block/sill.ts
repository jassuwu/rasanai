import * as THREE from 'three/webgpu'
import { texture, uniform, uv, vec3 } from 'three/tsl'
import { random } from '@core/feel'

const OVER = 1.14

/**
 * Your own window: the sill you lean on, a plant, the edge of a curtain. Too close to be sharp, so it is painted
 * once, very small, and stretched; that is what being out of focus is.
 */
export function sill(tall: boolean) {
  const canvas = document.createElement('canvas')
  const c = canvas.getContext('2d')!
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.premultiplyAlpha = true
  tex.generateMipmaps = false
  tex.minFilter = THREE.LinearFilter
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true })
  const show: any = uniform(1)
  const t: any = texture(tex, uv())
  m.colorNode = t.rgb.mul(vec3(0.55)).mul(show)
  m.opacityNode = t.a.mul(show)
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m)
  mesh.renderOrder = 50
  mesh.frustumCulled = false
  let aspect = 1

  function paint() {
    // The picture is a little larger than the screen all round, so leaning never finds its edge.
    const H = 260
    const W = Math.max(100, Math.round(H * aspect))
    canvas.width = W; canvas.height = H
    const rng = random('my own sill')
    const soft = (draw: () => void, blur: number) => { c.save(); if ('filter' in c) c.filter = `blur(${blur}px)`; draw(); c.restore() }
    const Y = (screen: number) => H * (0.5 + (screen - 0.5) / OVER)
    const edge = Y(tall ? 0.915 : 0.94)
    soft(() => {
      const g = c.createLinearGradient(0, edge, 0, H)
      g.addColorStop(0, '#5b4638'); g.addColorStop(0.1, '#30241e'); g.addColorStop(0.4, '#191312'); g.addColorStop(1, '#0d0b0b')
      c.fillStyle = g
      c.fillRect(-20, edge, W + 40, H)
    }, tall ? 2 : 2.6)
    if (tall) return void (tex.needsUpdate = true)
    // A curtain gathered on the left, and the frame it hangs from.
    soft(() => {
      const g = c.createLinearGradient(W * 0.03, 0, W * 0.12, 0)
      for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, i % 2 ? '#2b2126' : '#0c090c')
      c.fillStyle = g
      c.beginPath(); c.moveTo(-20, -20); c.lineTo(W * 0.112, -20)
      c.bezierCurveTo(W * 0.108, H * 0.4, W * 0.088, H * 0.62, W * 0.094, H * 1.05); c.lineTo(-20, H * 1.05); c.fill()
    }, 3.6)
    // A plant on the right. Thick upright blades, because anything finer than this turns to fog out of focus.
    const px = W * 0.888, py = Y(0.885)
    soft(() => {
      const blades = 9
      for (let i = 0; i < blades; i++) {
        const side = (i / (blades - 1) - 0.5) * 2
        const x0 = px + side * 9, tall = (62 - Math.abs(side) * 20) * rng.range(0.78, 1.12), x1 = x0 + side * rng.range(10, 19) + rng.range(-3, 3), w = rng.range(4.2, 5.8)
        const g = c.createLinearGradient(x0 - w, 0, x0 + w, 0)
        g.addColorStop(0, '#2b3426'); g.addColorStop(0.32, '#151c15'); g.addColorStop(1, '#0a0e0b')
        c.fillStyle = g
        c.beginPath(); c.moveTo(x0 - w * 0.7, py + 4)
        c.bezierCurveTo(x0 - w * 1.2, py - tall * 0.4, x1 - w * 0.9, py - tall * 0.75, x1, py - tall)
        c.bezierCurveTo(x1 + w * 0.7, py - tall * 0.7, x0 + w * 1.3, py - tall * 0.4, x0 + w * 0.7, py + 4)
        c.fill()
        // The street shines through the thin top half of a few of them.
        if (i % 3 === 1 || i === 3) {
          const t = c.createLinearGradient(0, py - tall, 0, py - tall * 0.2)
          t.addColorStop(0, 'rgba(116,104,52,.62)'); t.addColorStop(0.45, 'rgba(92,92,48,.34)'); t.addColorStop(1, 'rgba(60,70,40,0)')
          c.fillStyle = t
          c.fill()
        }
      }
      const pot = c.createLinearGradient(px - 19, 0, px + 19, 0)
      pot.addColorStop(0, '#6b4836'); pot.addColorStop(0.25, '#33221b'); pot.addColorStop(1, '#120e0d')
      c.fillStyle = pot
      c.beginPath(); c.moveTo(px - 15, py); c.lineTo(px + 15, py); c.lineTo(px + 11, H * 1.02); c.lineTo(px - 11, H * 1.02); c.fill()
      c.fillRect(px - 18, py - 3, 36, 8)
    }, 1.35)
    tex.needsUpdate = true
  }
  return {
    mesh, show,
    size(a: number) { aspect = a; paint() },
    /** Sits just in front of the eye and slides against it, which is most of what makes leaning feel like leaning. */
    follow(camera: THREE.PerspectiveCamera, x: number, y: number, away: number, here = 1) {
      const d = 0.5
      const h = 2 * d * Math.tan((camera.fov * Math.PI) / 360)
      const k = OVER + away * 0.5
      mesh.scale.set(h * camera.aspect * k, h * k, 1)
      mesh.position.set(-x * h * 0.05, -y * h * 0.028 - away * h * 0.35, -d).applyQuaternion(camera.quaternion).add(camera.position)
      mesh.quaternion.copy(camera.quaternion)
      show.value = Math.max(0, 1 - away * 1.6) * here
      mesh.visible = show.value > 0.01
    },
  }
}
