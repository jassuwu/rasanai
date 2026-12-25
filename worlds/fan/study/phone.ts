// bun tools/shot.ts fan worlds/fan/study/phone.ts --phone --dpr 2
// Real fingers, through the browser's own touch pipeline.
import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => {
  const cdp = await s.page.context().newCDPSession(s.page)
  type P = [number, number]
  const send = (type: string, ...pts: P[]) => cdp.send('Input.dispatchTouchEvent', { type: type as any, touchPoints: pts.map(([x, y], id) => ({ x, y, id, radiusX: 8, radiusY: 8, force: 0.6 })) })
  const tap = async (p: P, hold = 0.09) => { await send('touchStart', p); await s.wait(hold); await send('touchEnd'); await s.wait(0.05) }
  const slide = async (a: P, b: P, sec: number) => { for (let i = 1; i <= 8; i++) { await send('touchMove', [a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8]); await s.wait(sec / 8) } }
  const now = () => s.eval<any>(`({ grip: __test.now.grip, key: __test.m.key, swing: __test.m.swinging, lean: +__test.now.lean.toFixed(2), petals: +__test.petals.mine.toFixed(2), scroll: scrollY, words: [...document.querySelectorAll('body *')].filter((e) => !e.children.length && e.textContent.trim() && getComputedStyle(e).opacity > 0.3 && !/SCRIPT|STYLE/.test(e.tagName)).map((e) => e.textContent.trim()).join(' | ').slice(0, 160) })`)
  const say = async (what: string) => s.log(what, JSON.stringify(await now()))
  const at = async (i: number): Promise<P> => (await s.eval(`(() => { const v = (${i} > 3 ? __test.fan.knobCap : __test.fan.keyMeshes[${i}]).getWorldPosition(new __test.h.eye.constructor()).project(__test.st.camera); return [(v.x / 2 + 0.5) * innerWidth, (0.5 - v.y / 2) * innerHeight] })()`)) as P
  s.log('coarse', await s.eval(`matchMedia('(pointer: coarse)').matches`)); await s.wait(0.6); await s.snap('title')
  const b = (await s.page.locator('.enter').boundingBox())!
  await tap([b.x + b.width / 2, b.y + b.height / 2]); await s.wait(2.4); await say('in'); await s.snap('in')
  for (const i of [3, 1, 4, 0, 2]) { await tap(await at(i)); await s.wait(0.5); await say(i > 3 ? 'knob' : 'key ' + i) }
  await tap(await at(4)); await s.wait(0.9); await say('knob again'); await s.snap('keys')
  await s.eval(`__test.sings(true); 0`)
  await send('touchStart', [195, 330]); await s.wait(0.15); await say('0.15 s'); await s.wait(1); await say('holding'); await s.snap('holding')
  await slide([195, 330], [195, 180], 0.4); await s.wait(0.4); await say('thumb up'); await slide([195, 180], [300, 420], 0.4); await s.wait(0.3); await say('thumb down'); await s.snap('thumb')
  await send('touchEnd'); await s.wait(0.9); await say('let go')
  await send('touchStart', [195, 330]); await s.wait(0.2); await send('touchStart', [195, 330], [100, 500]); await s.wait(0.2); await send('touchEnd', [100, 500]); await s.wait(0.2); await say('two fingers, one gone'); await send('touchEnd'); await s.wait(0.9); await say('none')
  await send('touchStart', [195, 330]); await s.wait(0.3); await send('touchCancel'); await s.wait(0.9); await say('cancelled')
  await s.page.setViewportSize({ width: 844, height: 390 }); await s.wait(1); await s.snap('turned'); await tap(await at(3)); await s.wait(0.4); await say('turned, key 3')
  await send('touchStart', [420, 180]); await s.wait(1.2); await s.snap('turned-near'); await send('touchEnd'); await s.wait(0.8); await say('end')
}
