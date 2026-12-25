// What a washed floor gives back: the street upside down. It is drawn small, from one merged shape in one plain material,
// because everything in it is seen through water: outlines, the sky between them, the flame, and the hand that works above.
import * as THREE from 'three/webgpu'
import { Fn, attribute, dot, float, fract, max, mix, normalWorld, positionWorld, screenUV, step, texture, uniform, vec2, vec3 } from 'three/tsl'
import type { Stage } from '@core/stage'
import { FLAME } from './house'
import type { Sky } from './sky'

export interface Wet {
  /** the colour above this place on the ground. `bend` moves it sideways, `soft` 0..1 blurs it */
  seen(bend: any, soft: any): any
  /** the light of this hour */
  set(key: THREE.Color, sky: Sky, flame: number): void
  /** the things that stand round it, and those that move over it */
  fill(still: THREE.Object3D[], moving: THREE.SkinnedMesh[]): void
  draw(): void
}

/** What a thing looks like from far away in poor light. Set by whoever made the material, else its plain colour. */
const tint = (m: any): THREE.Color => m.userData.seen ?? (m.map || !m.color ? new THREE.Color(0.2, 0.15, 0.12) : m.color)

/** about where one sits */
const HERE = new THREE.Vector3(0, 0.4, 0.5)

export function makeWet(st: Stage, sky: Sky): Wet {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera()
  const target = new THREE.RenderTarget(480, 300, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })
  st.resize((w, h) => { const k = Math.min(1, Math.sqrt(1.3e6 / (w * h))) * 0.42; target.setSize(Math.round(w * k), Math.round(h * k)) })

  const above = uniform(new THREE.Color()), band = uniform(new THREE.Color()), key = uniform(new THREE.Color()), toKey = uniform(new THREE.Vector3(0, 0.2, -1)), lamp = uniform(0)
  /** daylight from above, the bright end of the street, and the lamp, on something of this colour */
  const lit = (colour: any) => Fn(() => {
    const n: any = (normalWorld as any).toVar(), to: any = vec3(FLAME.x, FLAME.y, FLAME.z).sub(positionWorld).toVar(), d2 = max(dot(to, to), 0.02)
    const day = (above as any).mul(n.y.mul(0.4).add(0.5)).add((band as any).mul(max(dot(n, toKey), 0).mul(0.45)))
    return colour.mul(day.add((key as any).mul(max(dot(n, toKey), 0).mul(0.2))).add(vec3(1, 0.29, 0.05).mul((lamp as any).mul(max(dot(n, to.normalize()), 0)).div(d2)).mul(0.32)))
  })()

  let moving: THREE.SkinnedMesh[] = [], copies: THREE.SkinnedMesh[] = []
  const fill = (still: THREE.Object3D[], hands: THREE.SkinnedMesh[]) => {
    const at: number[] = [], facing: number[] = [], colour: number[] = [], index: number[] = []
    const v = new THREE.Vector3(), nm = new THREE.Matrix3(), m4 = new THREE.Matrix4(), box = new THREE.Box3()
    /** Everything within one `cell` becomes one point. Most of a tree goes that way, and nobody misses it in a puddle. */
    const put = (g: THREE.BufferGeometry, world: THREE.Matrix4, c: THREE.Color, cell: number) => {
      const p = g.attributes.position, n = g.attributes.normal, ix = g.index, count = ix ? ix.count : p.count
      if (!n) return
      nm.getNormalMatrix(world)
      const seen = new Int32Array(p.count).fill(-1), cells = new Map<number, number>()
      const point = (j: number) => {
        if (seen[j] >= 0) return seen[j]
        v.fromBufferAttribute(p, j).applyMatrix4(world)
        const key = cell && (Math.floor(v.x / cell) & 0x1ffff) * 2 ** 34 + (Math.floor(v.y / cell) & 0x1ffff) * 2 ** 17 + (Math.floor(v.z / cell) & 0x1ffff)
        const known = cell ? cells.get(key) : undefined
        if (known !== undefined) return (seen[j] = known)
        const k = at.length / 3
        at.push(v.x, v.y, v.z)
        v.fromBufferAttribute(n, j).applyMatrix3(nm).normalize(); facing.push(v.x, v.y, v.z)
        colour.push(c.r, c.g, c.b)
        if (cell) cells.set(key, k)
        return (seen[j] = k)
      }
      for (let i = 0; i + 2 < count; i += 3) {
        const q = point(ix ? ix.getX(i) : i), r = point(ix ? ix.getX(i + 1) : i + 1), s = point(ix ? ix.getX(i + 2) : i + 2)
        if (q !== r && r !== s && s !== q) index.push(q, r, s)
      }
    }
    for (const o of still) {
      o.updateMatrixWorld(true)
      o.traverse((c: any) => {
        if (!c.isMesh || c.isSkinnedMesh || c.material.transparent || c.userData.small) return
        if (c.geometry.boundingSphere === null) c.geometry.computeBoundingSphere()
        if (c.geometry.boundingSphere.radius * c.matrixWorld.getMaxScaleOnAxis() < 0.02) return
        if (c.isInstancedMesh) { for (let i = 0; i < c.count; i++) { c.getMatrixAt(i, m4); put(c.geometry, m4.premultiply(c.matrixWorld), tint(c.material), 0) } return }
        if (c.geometry.boundingBox === null) c.geometry.computeBoundingBox()
        // two of the mirror's own dots, as far away as it is
        const far = box.copy(c.geometry.boundingBox).applyMatrix4(c.matrixWorld).distanceToPoint(HERE)
        const many = (c.geometry.index ?? c.geometry.attributes.position).count
        put(c.geometry, c.matrixWorld, tint(c.material), many > 3000 ? far * (many > 2e5 ? 0.016 : 0.0055) : 0)
      })
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(facing, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(colour, 3))
    g.setIndex(index)
    const plain = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
    plain.colorNode = lit(Fn(() => {
      // the red and white foot of the wall, the one pattern worth knowing again in water
      const p: any = positionWorld, on = step(0.12, p.y).mul(step(p.y, 0.46)).mul(step(-1.1, p.x)).mul(step(p.x, -0.35)).mul(step(p.z, -1.45))
      return mix(attribute('tint', 'vec3'), mix(vec3(0.3, 0.07, 0.045), vec3(0.7, 0.66, 0.58), step(0.5, fract(p.z.add(p.x).div(0.21)))), on)
    })())
    const all = new THREE.Mesh(g, plain)
    all.frustumCulled = false
    // the flame itself, a drop of light
    const drop = new THREE.SphereGeometry(0.02, 8, 6).scale(1, 2.2, 1).translate(FLAME.x, FLAME.y - 0.03, FLAME.z)
    const hot = new THREE.MeshBasicNodeMaterial({ fog: false })
    hot.colorNode = vec3(7, 3.1, 0.75).mul((lamp as any).mul(0.3))
    const dome = new THREE.Mesh(sky.dome.geometry, sky.dome.material)
    dome.frustumCulled = false; dome.renderOrder = -10
    scene.add(dome, all, new THREE.Mesh(drop, hot))
    const flesh = new THREE.MeshBasicNodeMaterial()
    flesh.colorNode = lit(vec3(0.3, 0.155, 0.095))
    const cloth = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
    cloth.colorNode = lit(vec3(0.05, 0.12, 0.125))
    // a low eye has its shoulder under the floor, and there is nothing to see down there
    flesh.maskNode = cloth.maskNode = (positionWorld as any).y.greaterThan(0)
    moving = hands
    copies = moving.map((from, i) => { const c = new THREE.SkinnedMesh(from.geometry, i ? cloth : flesh); c.bind(from.skeleton, from.bindMatrix); c.bindMode = from.bindMode; c.matrixAutoUpdate = false; c.frustumCulled = false; scene.add(c); return c })
    scene.fogNode = st.scene.fogNode
  }

  // the world turned over at the ground. A camera cannot mirror, so three gives it back with left and right changed over.
  const over = new THREE.Matrix4().makeScale(1, -1, 1)
  camera.matrixAutoUpdate = false
  const picture: any = texture(target.texture)
  return {
    fill,
    seen: (bend, soft) => {
      // a skin of water stretches what stands in it downwards
      const where = vec2((screenUV as any).x.oneMinus(), (screenUV as any).y).add(bend), lod = float(soft).mul(3.2).add(0.6)
      const s = (dy: number, w: number) => picture.sample(where.add(vec2(0, dy).mul(float(soft).mul(0.8).add(0.2)))).level(lod).rgb.mul(w)
      return s(0, 0.4).add(s(0.012, 0.2)).add(s(-0.012, 0.2)).add(s(0.028, 0.1)).add(s(-0.028, 0.1))
    },
    set(k, sky, flame) {
      above.value.copy(sky.zenith).lerp(sky.near, 0.25).multiplyScalar(1.1); band.value.copy(sky.near)
      key.value.copy(k); (toKey.value as THREE.Vector3).copy(sky.toKey); lamp.value = flame
    },
    draw() {
      const c = st.camera
      c.updateMatrixWorld()
      camera.matrix.multiplyMatrices(over, c.matrixWorld)
      camera.projectionMatrix.copy(c.projectionMatrix); camera.projectionMatrixInverse.copy(c.projectionMatrixInverse)
      camera.updateMatrixWorld(true)
      moving.forEach((from, i) => { let on = true; from.traverseAncestors((a) => { on &&= a.visible }); copies[i].visible = on && from.visible; copies[i].matrix.copy(from.matrixWorld); copies[i].matrixWorld.copy(from.matrixWorld) })
      const was = st.renderer.getRenderTarget()
      st.renderer.setRenderTarget(target)
      st.renderer.render(scene, camera)
      st.renderer.setRenderTarget(was)
    },
  }
}
