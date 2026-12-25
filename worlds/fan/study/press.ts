import type { Shot } from '../../../tools/shot'
/** Presses every control with a real pointer and says what happened. */
export default async (s: Shot) => {
  const now = async (say: string) => s.log(say, JSON.stringify(await s.eval(`({ ...__test.now, key: __test.m.key, swinging: __test.m.swinging })`)))
  const b = (await s.page.locator('.enter').boundingBox())!
  await s.move((b.x + b.width / 2) / 1280, (b.y + b.height / 2) / 720, 0.2); await s.down(); await s.up(); await s.wait(1.5)
  for (const i of [3, 1, 4, 0, 2]) {
    await s.move(0.5, 0.45, 0.3); await s.wait(0.5)
    const [x, y] = await s.eval(`(() => { const v = (${i} > 3 ? __test.fan.knobCap : __test.fan.keyMeshes[${i}]).getWorldPosition(new __test.h.eye.constructor()).project(__test.st.camera); return [v.x / 2 + 0.5, 0.5 - v.y / 2] })()`) as [number, number]
    // Straight to where it was when the eye found it, press at once: no correcting.
    await s.move(x, y, 0.25); await s.down(); await now('press ' + i); await s.wait(0.06); await s.up(); await s.wait(0.5); await now('  after')
  }
}
