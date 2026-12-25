// The one light. A flame is a small upright ellipsoid, so its shadows are crisp at the foot of a thing and melt with
// distance, and melt more vertically than sideways. The room goes through a contact-hardening cube map. The hand sits
// centimetres from the flame, where only its outline matters, so it gets a small blurred cube of its own.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'

// The graph types cannot follow a shader this loose, so they are left out of it.
const { abs, cross, cubeTexture, dot, float, Fn, fract, If, Loop, max, min, normalize, normalWorldGeometry, positionWorld, screenCoordinate, smoothstep, sqrt, uniform, vec2, vec3, vec4 } = TSL as any
const { PointShadowNode } = THREE as any

/** Room things are drawn into the room cube, near things (hand, match, box) into the near cube. */
export const ROOM = 2
export const NEAR = 1

const NEAR_PLANE = 0.02
const FAR = 10

// same order and orientation as three's own point shadows on WebGPU
const DIRS = [[-1, 0, 0], [1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((v) => new THREE.Vector3(...(v as [number, number, number])))
const UPS = [[0, 1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [0, 1, 0], [0, 1, 0]].map((v) => new THREE.Vector3(...(v as [number, number, number])))

export interface FlameLight {
  light: THREE.PointLight
  /** Half height and half width of the glowing part, metres. */
  size: { value: THREE.Vector2 }
  /** Metres from the flame at which its light has been halved, and where the dark starts to win: dust in the air, and an eye
   *  that has just been dazzled. One match shows a tenth of a room. */
  falls: { value: THREE.Vector2 }
  /** Shadow (0..1) at a world position, for things that are not surfaces: dust, smoke. */
  near(dir: any): any
  /** Which cube faces were drawn last frame. */
  faces: number
  update(camera: THREE.PerspectiveCamera): void
}

export function flameLight(renderer: THREE.WebGPURenderer, scene: THREE.Scene, frame: any): FlameLight {
  const light = new THREE.PointLight('#ff9d4a', 0, 0, 2)
  light.name = 'flame'
  light.layers.enable(ROOM)
  light.castShadow = true
  const shadow = light.shadow
  shadow.mapSize.set(1024, 1024)
  shadow.camera.near = NEAR_PLANE
  shadow.camera.far = FAR
  shadow.camera.layers.set(ROOM)
  const size = uniform(new THREE.Vector2(0.011, 0.0045))
  const falls = uniform(new THREE.Vector2(0.6, 1.5))

  // --- the hand's outline, seen from the flame
  const outline = new THREE.CubeRenderTarget(128, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true,
  } as any)
  outline.texture.name = 'hand outline'
  // a dying flame sits millimetres from the stick, and a near plane cuts differently on every side of the cube
  const eyes = new THREE.CubeCamera(0.0012, 1.2, outline as any)
  eyes.layers.set(NEAR)
  const mark = new THREE.NodeMaterial()
  const uLight = uniform(new THREE.Vector3())
  mark.fragmentNode = vec4(1, positionWorld.sub(uLight).length(), 0, 1)
  mark.side = THREE.DoubleSide

  const noise = Fn(() => fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy.add(frame.mul(5.588238)), vec2(0.06711056, 0.00583715))))))

  const near = Fn(([dir]: any) => {
    const far0: any = cubeTexture(outline.texture, dir).level(4)
    const covered = float(0).toVar()
    If(far0.r.greaterThan(0.002), () => {
      const mean = far0.g.div(far0.r).max(0.012)
      // angle the flame spans, seen from what blocks it
      const spread = min(size.y.add(size.x).mul(0.5).div(mean), 0.5)
      const lod = max(float(1), spread.mul(128 / 1.57 * 0.55).log2())
      const t = normalize(cross(vec3(0.0001, 1, 0.0002), dir)).toConst()
      const b = cross(dir, t).toConst()
      const phi = noise().mul(6.2831853)
      Loop(6, ({ i }: any) => {
        const r = sqrt(float(i).add(0.5).div(6))
        const a = float(i).mul(2.399963).add(phi)
        const o = vec2(a.cos(), a.sin()).mul(r).mul(spread)
        covered.addAssign((cubeTexture(outline.texture, dir.add(t.mul(o.x)).add(b.mul(o.y))).level(lod) as any).r)
      })
      covered.divAssign(6)
    })
    return covered.clamp(0, 1).oneMinus()
  })

  // --- the room
  const linear = (d: any, dir: any) => {
    const a: any = abs(dir)
    const z = float(NEAR_PLANE * FAR).div(float(FAR).sub(d.mul(FAR - NEAR_PLANE)))
    return z.mul(dir.length()).div(max(a.x, a.y, a.z))
  }
  const filter = Fn(({ depthTexture, bd3D, distance }: any) => {
    const n = normalWorldGeometry
    const t = normalize(cross(vec3(0.0001, 1, 0.0002), bd3D)).toConst()
    const b = cross(bd3D, t).toConst()
    const phi = noise().mul(6.2831853).toConst()
    // Compare against the plane of the receiver, not one depth: a floor seen at a grazing angle does not shadow itself.
    const facing = dot(n, bd3D).toConst()
    const surface = (dir: any) => {
      const f = dot(n, normalize(dir))
      const plane = facing.mul(distance).div(f.abs().max(0.02).mul(f.sign()))
      return plane.clamp(distance.mul(0.86), distance.mul(1.16)).sub(distance.mul(0.003).add(0.003))
    }
    const offset = (i: any, count: number, scale: any) => {
      const r = sqrt(float(i).add(0.5).div(count))
      const a = float(i).mul(2.399963).add(phi)
      return t.mul(a.cos().mul(r).mul(size.y)).add(b.mul(a.sin().mul(r).mul(size.x))).mul(scale)
    }
    // how far away is whatever stands between here and the flame
    const sum = float(0).toVar()
    const hits = float(0).toVar()
    const reach = float(1 / 0.3).sub(float(1).div(distance)).max(0.4).toConst()
    Loop(12, ({ i }: any) => {
      const dir = bd3D.add(offset(i, 12, reach)).toConst()
      const at = linear((cubeTexture(depthTexture, dir) as any).r, dir)
      If(at.lessThan(surface(dir)), () => { sum.addAssign(at); hits.addAssign(1) })
    })
    const lit = float(1).toVar()
    If(hits.greaterThan(0), () => {
      const mean = sum.div(hits).max(0.05)
      const scale = float(1).div(mean).sub(float(1).div(distance)).max(0.02).toConst()
      const open = float(0).toVar()
      Loop(20, ({ i }: any) => {
        const dir = bd3D.add(offset(i, 20, scale)).toConst()
        const at = linear((cubeTexture(depthTexture, dir) as any).r, dir)
        open.addAssign(at.lessThan(surface(dir)).select(0, 1))
      })
      lit.assign(open.div(20))
    })
    // An eye used to the dark never lets the nearest thing burn white, so close to the flame the inverse square is eased.
    const eased = distance.mul(distance).div(distance.mul(distance).add(falls.x.mul(falls.x))).div(distance.div(falls.y).pow(2).add(1))
    return lit.mul(smoothstep(0.0, 0.16, distance).mix(1, near(bd3D))).mul(eased)
  })

  class FlameShadow extends PointShadowNode {
    static get type() { return 'FlameShadow' }
    getShadowFilterFn() { return filter }
    /** three does not ask the filter about anything nearer than the near plane, and a wick held in the flame would burn white. */
    setupShadowFilter(builder: any, inputs: any) {
      const to = inputs.shadowCoord.xyz, a: any = abs(to), d2 = dot(to, to)
      return max(a.x, a.y, a.z).lessThan(NEAR_PLANE).select(d2.div(d2.add(falls.x.mul(falls.x))), super.setupShadowFilter(builder, inputs))
    }
    setupRenderTarget(s: any, builder: any) {
      const made = super.setupRenderTarget(s, builder)
      const d = made.depthTexture
      d.compareFunction = null
      d.type = THREE.FloatType
      // three asks for linear filtering here, which plain depth reads do not allow
      for (const k of ['minFilter', 'magFilter']) Object.defineProperty(d, k, { get: () => THREE.NearestFilter, set() {} })
      return made
    }
    renderShadow(f: any) {
      const { shadow: s, shadowMap, light: l } = this as any
      const r = f.renderer
      const cam = s.camera
      shadowMap.setSize(s.mapSize.width, s.mapSize.width)
      const clear = r.autoClear
      r.autoClear = false
      eye.setFromMatrixPosition(l.matrixWorld)
      s.matrix.makeTranslation(-eye.x, -eye.y, -eye.z)
      for (let face = 0; face < 6; face++) {
        if (!(me.faces & (1 << face))) continue
        r.setRenderTarget(shadowMap, face)
        r.clear()
        cam.position.copy(eye)
        cam.up.copy(UPS[face])
        cam.lookAt(look.copy(eye).add(DIRS[face]))
        cam.updateMatrixWorld()
        view.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
        s._frustum.setFromProjectionMatrix(view, cam.coordinateSystem, cam.reversedDepth)
        r.render(f.scene, cam)
      }
      r.autoClear = clear
    }
  }
  const eye = new THREE.Vector3()
  const look = new THREE.Vector3()
  const view = new THREE.Matrix4()
  shadow.shadowNode = new (FlameShadow as any)(light) as any

  // Sight lines into the picture. A face nobody can see a shadow from does not need drawing.
  const probes: THREE.Vector3[] = []
  for (const x of [-1.08, -0.72, -0.36, 0, 0.36, 0.72, 1.08]) for (const y of [-1.08, -0.54, 0, 0.54, 1.08]) for (const d of [0.12, 0.4, 0.9, 1.8, 3.2, 5, 7.5]) probes.push(new THREE.Vector3(x, y, d))
  const p = new THREE.Vector3()
  const old = new THREE.Color()

  const me: FlameLight = {
    light, size, falls, near, faces: 63,
    update(camera) {
      eye.copy(light.position)
      uLight.value.copy(eye)
      const h = Math.tan((camera.fov * Math.PI) / 360)
      let mask = 0
      for (let i = 0; i < probes.length; i++) {
        const q = probes[i]
        p.set(q.x * h * camera.aspect * q.z, q.y * h * q.z, -q.z).applyMatrix4(camera.matrixWorld).sub(eye)
        const ax = Math.abs(p.x), ay = Math.abs(p.y), az = Math.abs(p.z)
        const m = Math.max(ax, ay, az) * 0.86
        // the cube is stored mirrored in x, see DIRS
        if (ax > m) mask |= p.x > 0 ? 2 : 1
        if (ay > m) mask |= p.y > 0 ? 4 : 8
        if (az > m) mask |= p.z > 0 ? 16 : 32
      }
      me.faces = mask
      if (light.intensity <= 0) return
      eyes.position.copy(eye)
      eyes.updateMatrixWorld()
      const target = renderer.getRenderTarget()
      const bg = scene.background
      const over = scene.overrideMaterial
      renderer.getClearColor(old as any)
      const alpha = renderer.getClearAlpha()
      scene.background = null
      scene.overrideMaterial = mark
      renderer.setClearColor(0, 0)
      const cast = light.castShadow
      light.castShadow = false
      eyes.update(renderer as any, scene)
      light.castShadow = cast
      renderer.setClearColor(old, alpha)
      scene.overrideMaterial = over
      scene.background = bg
      renderer.setRenderTarget(target)
    },
  }
  return me
}
