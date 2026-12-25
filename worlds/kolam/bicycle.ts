// A black roadster, the kind every house has one of: double top light brackets, rod brakes, carrier, dynamo long dead.
import * as THREE from 'three/webgpu'
import { Fn, float, mix, positionLocal, smoothstep, vec3 } from 'three/tsl'
import { vnoise } from './flour'
import { block, rod, solid, tube } from './make'

const R = 0.345
const BASE = 1.14

export function makeBicycle() {
  const g = new THREE.Group()
  const p: any = positionLocal
  const enamel = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 0.5, clearcoatRoughness: 0.3 })
  const chips = vnoise(p.xy.mul(70)).mul(0.6).add(vnoise(p.zy.mul(33)).mul(0.4))
  enamel.colorNode = mix(vec3(0.012, 0.014, 0.016), vec3(0.16, 0.07, 0.035), smoothstep(0.7, 0.78, chips))
  enamel.roughnessNode = mix(float(0.34), float(0.9), smoothstep(0.66, 0.78, chips))
  const steel = new THREE.MeshPhysicalNodeMaterial({ metalness: 1 })
  // years of rain: rust in long stretches, not in spots
  const rust = vnoise(p.xy.mul(7)).mul(0.6).add(vnoise(p.xy.mul(19)).mul(0.25)).add(vnoise(p.xy.mul(160)).mul(0.15))
  steel.colorNode = mix(vec3(0.5, 0.5, 0.48), vec3(0.24, 0.12, 0.065), smoothstep(0.42, 0.78, rust))
  steel.roughnessNode = mix(float(0.34), float(0.8), smoothstep(0.3, 0.78, rust))
  const rubber = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.92 })
  rubber.colorNode = Fn(() => mix(vec3(0.022, 0.021, 0.02), vec3(0.17, 0.09, 0.06), smoothstep(0.42, 0.8, vnoise(p.xy.mul(26)).mul(0.6).add(vnoise(p.xy.mul(90)).mul(0.4)))))()
  const hide = new THREE.MeshPhysicalNodeMaterial({ color: '#2a1810', roughness: 0.5 })

  // x runs from the back wheel (0) to the front (BASE); y up
  const wheel = (x: number) => {
    const tyre = new THREE.TorusGeometry(R - 0.019, 0.0195, 12, 72)
    const rim = [new THREE.TorusGeometry(R - 0.043, 0.011, 8, 72), new THREE.CylinderGeometry(0.019, 0.019, 0.09, 16).rotateX(Math.PI / 2), new THREE.CylinderGeometry(0.027, 0.027, 0.006, 16).rotateX(Math.PI / 2).translate(0, 0, 0.03), new THREE.CylinderGeometry(0.027, 0.027, 0.006, 16).rotateX(Math.PI / 2).translate(0, 0, -0.03)]
    const n = x > 0 ? 32 : 40
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, side = i % 2 ? 1 : -1, b = a + (i % 4 < 2 ? 1 : -1) * 1.1
      rim.push(rod([Math.cos(b) * 0.025, Math.sin(b) * 0.025, side * 0.03], [Math.cos(a) * (R - 0.05), Math.sin(a) * (R - 0.05), 0], 0.0011, 4) as any)
    }
    const w = new THREE.Group()
    w.add(solid(tyre, rubber), solid(rim, steel))
    w.position.set(x, R, 0)
    const guard: [number, number, number][] = []
    for (let i = 0; i <= 14; i++) { const a = x > 0 ? 0.35 + (i / 14) * 2.0 : 0.2 + (i / 14) * 2.75; guard.push([x + Math.cos(a) * (R + 0.02), R + Math.sin(a) * (R + 0.02), 0]) }
    const curve = new THREE.CatmullRomCurve3(guard.map((q) => new THREE.Vector3(...q)))
    const shape = new THREE.Shape()
    shape.absarc(0, 0, 0.03, -1.25, 1.25, false); shape.absarc(0, 0, 0.0285, 1.25, -1.25, true)
    const fender = new THREE.ExtrudeGeometry(shape, { steps: 40, extrudePath: curve, curveSegments: 6 })
    g.add(w, solid(fender, enamel))
    g.add(solid([rod([x, R, 0.045], [guard[4][0], guard[4][1], 0.03], 0.0022, 5), rod([x, R, -0.045], [guard[4][0], guard[4][1], -0.03], 0.0022, 5)], steel))
    return w
  }
  wheel(0)
  const front = wheel(BASE)
  void front
  const bb: [number, number, number] = [0.47, 0.29, 0], seat: [number, number, number] = [0.29, 0.86, 0], headB: [number, number, number] = [BASE - 0.17, 0.72, 0], headT: [number, number, number] = [BASE - 0.215, 0.89, 0]
  const frame: THREE.BufferGeometry[] = [
    rod(bb, seat, 0.0145), rod([headT[0] + 0.006, headT[1] - 0.03, 0], [seat[0] + 0.005, seat[1] - 0.02, 0], 0.0135), rod([headB[0], headB[1] + 0.02, 0], bb, 0.0145), rod(headB, headT, 0.019),
    rod([bb[0], bb[1], 0.03], [0, R, 0.058], 0.0085), rod([bb[0], bb[1], -0.03], [0, R, -0.058], 0.0085), rod([seat[0] - 0.005, seat[1] - 0.03, 0.014], [0, R, 0.058], 0.0075), rod([seat[0] - 0.005, seat[1] - 0.03, -0.014], [0, R, -0.058], 0.0075),
    tube([[headB[0] + 0.004, headB[1] - 0.02, 0.052], [BASE - 0.12, 0.55, 0.055], [BASE - 0.03, 0.39, 0.056], [BASE, R, 0.056]], 0.0095), tube([[headB[0] + 0.004, headB[1] - 0.02, -0.052], [BASE - 0.12, 0.55, -0.055], [BASE - 0.03, 0.39, -0.056], [BASE, R, -0.056]], 0.0095),
    rod([headB[0] + 0.004, headB[1] - 0.02, 0.055], [headB[0] + 0.004, headB[1] - 0.02, -0.055], 0.012), new THREE.CylinderGeometry(0.024, 0.024, 0.075, 16).rotateX(Math.PI / 2).translate(...bb),
    // chain case
    block([0.0 - 0.05, R - 0.055, 0.052], [0.56, R - 0.03, 0.068], 0.006), block([-0.05, R + 0.035, 0.052], [0.52, R + 0.055, 0.068], 0.006), new THREE.CylinderGeometry(0.105, 0.105, 0.012, 32).rotateX(Math.PI / 2).translate(bb[0], bb[1] + 0.01, 0.058),
  ]
  // the little plate behind the head tube, and the carrier
  const carrier: THREE.BufferGeometry[] = []
  for (const z of [-0.075, -0.025, 0.025, 0.075]) carrier.push(rod([-0.27, 0.745, z], [0.2, 0.745, z], 0.0042, 6))
  for (const x of [-0.27, -0.03, 0.2]) carrier.push(rod([x, 0.745, -0.078], [x, 0.745, 0.078], 0.0045, 6))
  carrier.push(rod([0, R, 0.062], [-0.05, 0.745, 0.075], 0.0042, 6), rod([0, R, -0.062], [-0.05, 0.745, -0.075], 0.0042, 6))
  const bright: THREE.BufferGeometry[] = [
    rod([headT[0], headT[1], 0], [headT[0] - 0.02, headT[1] + 0.085, 0], 0.0115), rod([headT[0] - 0.02, headT[1] + 0.085, 0], [headT[0] + 0.03, headT[1] + 0.09, 0], 0.0125),
    tube([[0.76, 0.975, 0.275], [0.86, 0.985, 0.255], [0.945, 0.985, 0.17], [0.955, 0.98, 0], [0.945, 0.985, -0.17], [0.86, 0.985, -0.255], [0.76, 0.975, -0.275]], 0.011, { along: 60 }),
    // rod brakes, following the bars
    tube([[0.86, 0.955, 0.235], [0.93, 0.95, 0.16], [0.955, 0.945, 0.03], [0.985, 0.86, 0.0], [BASE - 0.05, 0.72, 0]], 0.004, { along: 40, round: 6 }), tube([[0.86, 0.955, -0.235], [0.93, 0.95, -0.16], [0.955, 0.945, -0.03]], 0.004, { along: 30, round: 6 }),
    rod([seat[0], seat[1], 0], [seat[0] - 0.02, seat[1] + 0.07, 0], 0.0125),
    // crank and pedals
    rod([bb[0], bb[1], 0.07], [bb[0] + 0.1, bb[1] - 0.135, 0.075], 0.0075), rod([bb[0], bb[1], -0.05], [bb[0] - 0.1, bb[1] + 0.135, -0.055], 0.0075),
    new THREE.SphereGeometry(0.028, 16, 10, 0, 6.3, 0, 1.6).translate(0.9, 0.995, 0.1),
  ]
  for (let i = 0; i < 2; i++) { const z = i ? -0.045 : 0.045, coil: [number, number, number][] = []; for (let k = 0; k <= 40; k++) coil.push([0.215 + Math.cos(k * 0.95) * 0.017, 0.925 + k * 0.0016, z + Math.sin(k * 0.95) * 0.017]); bright.push(tube(coil, 0.0032, { along: 160, round: 5 })) }
  const grips = [rod([0.77, 0.9755, 0.273], [0.67, 0.965, 0.28], 0.0155), rod([0.77, 0.9755, -0.273], [0.67, 0.965, -0.28], 0.0155), block([bb[0] + 0.065, bb[1] - 0.148, 0.08], [bb[0] + 0.145, bb[1] - 0.122, 0.165], 0.005), block([bb[0] - 0.145, bb[1] + 0.122, -0.16], [bb[0] - 0.065, bb[1] + 0.148, -0.065], 0.005)]
  const saddle = new THREE.SphereGeometry(1, 28, 16)
  const sp = saddle.attributes.position
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), k = (x + 1) / 2 // 0 back, 1 nose
    sp.setXYZ(i, 0.27 + x * 0.14, 0.99 + (y > 0 ? y * 0.024 : y * 0.034) + (k - 0.5) ** 2 * 0.03, z * (0.1 * (1 - k) ** 0.8 + 0.022))
  }
  saddle.computeVertexNormals()
  g.add(solid(frame, enamel), solid(carrier, enamel), solid(bright, steel), solid(grips, rubber), solid(saddle, hide))
  // a stand under the back wheel
  g.add(solid([tube([[0.02, R - 0.02, 0.075], [-0.06, 0.2, 0.09], [-0.1, 0.012, 0.13]], 0.007), tube([[0.02, R - 0.02, -0.075], [-0.06, 0.2, -0.09], [-0.1, 0.012, -0.13]], 0.007), rod([-0.1, 0.012, 0.13], [-0.1, 0.012, -0.13], 0.007)], enamel))
  return g
}
