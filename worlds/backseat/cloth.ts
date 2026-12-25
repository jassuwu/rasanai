import * as THREE from 'three/webgpu'
import { bakedLight, dashLight } from './light.ts'
import { roomLight } from './plan.ts'
import { shine, stuff } from './stuff.ts'

const inside: any = (bakedLight as any).add(dashLight)
/** One material for the car, one for the house and everything seen from it, one for whatever shines. All of them have two sides: a second material for the few things that need it took longer to make than it ever saved. */
export const cloth = {
  car: stuff(inside, { side: THREE.DoubleSide }), house: stuff(roomLight, { house: true, side: THREE.DoubleSide }), shine: shine(),
}
