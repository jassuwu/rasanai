import { writeFileSync } from 'node:fs'
import type { Shot } from '../../../tools/shot'
/** Run this whenever something that is part of the car itself changes: `bun tools/shot.ts lift worlds/lift/_study/bake.ts`. */
export default async (s: Shot) => {
  await s.wait(0.5)
  const data = (await s.eval(`(async () => {
    const { capture } = await import('/worlds/lift/_study/capture.ts'), t = __test, st = __stage.stage
    __test.still(true)
    const [key, second, bounce, under, sun, fill] = t.lights
    t.car.root.visible = true
    t.car.root.position.y = 0
    key.position.set(-0.52, 2.31, 0.42); key.target.position.set(0.16, 0, 0.98); key.intensity = 11
    second.position.set(0.56, 2.31, 0.5); second.target.position.set(0.05, 0, 0.9); second.intensity = 5.4
    bounce.position.set(0.05, 1.36, 0.14); bounce.intensity = 1.3
    under.position.set(0, 0.3, 0.95); under.intensity = 0.9
    sun.intensity = fill.intensity = 0
    for (const l of t.car.lamps) l.value = 1
    st.scene.updateMatrixWorld(true)
    key.shadow.needsUpdate = true
    return capture(st.renderer, st.scene, t.car.root, [t.ground, ...t.all.map((b) => b.root)])
  })()`)) as string
  const b = Buffer.from(data, 'base64')
  writeFileSync(new URL('../../../public/worlds/lift/car.bin', import.meta.url).pathname, b)
  s.log('car.bin', b.length)
}
