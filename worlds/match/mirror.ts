// An old mirror with most of its silver gone. It gives back one thing: a second match, as far behind the glass as
// yours is in front of it.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import { settle } from './age'

// The graph types cannot follow a shader this loose, so they are left out of it.
const { cameraPosition, exp, float, mix, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } = TSL as any

export interface Mirror { reflect(at: THREE.Vector3, power: number, height: number): void }

export function mirror(o: THREE.Object3D, grime: THREE.Texture): Mirror {
  o.updateMatrixWorld(true)
  const on = o.getWorldPosition(new THREE.Vector3())
  const facing = new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld)
  const image = uniform(new THREE.Vector3())
  const power = uniform(0)
  const tall = uniform(0.03)

  let m: any = null
  o.traverse((c) => {
    const k = c as THREE.Mesh
    if (!k.isMesh) return
    m ??= (k.material as THREE.Material).clone()
    k.material = m
  })
  const at = uv()
  const arm: any = texture(m.roughnessMap)
  const glass = smoothstep(0.24, 0.08, arm.g).mul(smoothstep(0.5, 0.8, arm.b))
  // the silver goes from the edges in
  const out = at.sub(vec2(0.747, 0.62)).div(vec2(0.242, 0.38)).abs()
  const cloud: any = (texture(grime, at.mul(1.9)) as any).r.mul(0.65).add((texture(grime, at.mul(5.3)) as any).r.mul(0.35))
  const gone = smoothstep(0.2, 0.33, cloud.add(smoothstep(0.5, 1.0, out.x.max(out.y)).mul(0.17))).toConst()
  // the bevel, which the scan has almost white
  const lip = smoothstep(0.5, 0.504, at.x).mul(smoothstep(0.225, 0.235, at.y)).mul(glass.oneMinus())

  const dir = positionWorld.sub(cameraPosition).normalize().toConst()
  const to = image.sub(cameraPosition).toConst()
  const miss = to.sub(dir.mul(to.dot(dir))).toConst()
  const side = miss.xz.length().div(tall.mul(0.17)).toConst(), up = miss.y.div(tall.mul(0.5)).toConst()
  const far = miss.length().toConst()
  const flame = exp(side.mul(side).add(up.mul(up)).negate()).mul(vec3(12, 7, 2.6))
  const halo = vec3(1, 0.5, 0.17).mul(exp(far.mul(-26)).mul(0.9).add(exp(far.mul(-5)).mul(0.12)).add(float(0.012).div(far.mul(far).add(0.3))))
  settle(o, {
    dust: 0.5,
    color: vec4(mix((texture(m.map) as any).rgb.mul(lip.mul(0.7).oneMinus()), mix(vec3(0.009, 0.0088, 0.008), vec3(0.052, 0.036, 0.022), gone), glass), 1),
    roughness: mix(arm.g, float(0.62), glass),
  })
  m.metalnessNode = arm.b.mul(glass.oneMinus())
  // a mirror keeps nothing, so it stays the one blank place in what is remembered
  m.emissiveNode = m.emissiveNode.mul(glass.mul(0.8).oneMinus()).add(flame.add(halo).mul(glass).mul(gone.mul(0.88).oneMinus()).mul(power))

  return {
    reflect(p, k, height) {
      const d = (p.x - on.x) * facing.x + (p.y - on.y) * facing.y + (p.z - on.z) * facing.z
      image.value.copy(p).addScaledVector(facing, -2 * d)
      power.value = k
      tall.value = Math.max(height, 0.008)
    },
  }
}
