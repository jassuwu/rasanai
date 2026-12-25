import type { Shot } from '../../../tools/shot'
/** A thumb on a phone: tap to take a pen, drag to write, two fingers to lean in. */
export default async (s: Shot) => {
  await s.wait(0.4); await s.snap('door')
  await s.begin()
  await s.page.waitForFunction(() => (window as any).__test?.holding, null, { timeout: 90e3 })
  await s.wait(0.5); await s.snap('counter')
  const at = async (x: number, y: number) => { const [a, b] = await s.eval<[number, number]>(`window.__test.toScreen(${x}, ${y})`); const [w, h] = await s.eval<[number, number]>('[innerWidth, innerHeight]'); return [a * w, b * h] }
  const touch = (list: number[][], id = 3) => s.page.evaluate(async ([list, id]) => {
    const c = document.querySelector('canvas')!, go = (t: string, [x, y]: number[]) => c.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, pointerId: id, pointerType: 'touch', isPrimary: true, bubbles: true, buttons: t === 'pointerup' ? 0 : 1, pressure: 0.5 }))
    go('pointerdown', list[0])
    for (const q of list) { go('pointermove', q); await new Promise(requestAnimationFrame) }
    go('pointerup', list[list.length - 1])
  }, [list, id] as const)
  const a = await at(70, 95), b = await at(170, 95), k = (b[0] - a[0]) / 100
  await touch(Array.from({ length: 110 }, (_, i) => [a[0] + i * 0.8 * k + Math.sin(i / 5) * 9 * k, a[1] + 34 - Math.cos(i / 5) * 9 * k]))
  await s.snap('scribbled'); await s.wait(1.8); await s.snap('hand out of the way')
  // the marker, by tapping it
  const m = await s.eval<number[]>(`(() => { const r = window.__test.rack.pens[3]; const v = r.tip.clone().addScaledVector(r.axis, 0.12).project(window.__stage.stage.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight] })()`)
  await touch([m, m]); await s.wait(1.6); await s.snap('took another')
  await s.eval(`void window.__test.under.list.length`)
  const g = await s.eval<number[]>(`(() => { const l = window.__test.under.list.find((x) => x.slot === 0).mesh.position.clone(); l.y = -0.084; l.x += 0.03; l.z += 0.075; l.project(window.__stage.stage.camera); return [(l.x + 1) / 2 * innerWidth, (1 - l.y) / 2 * innerHeight] })()`)
  await touch([g, g]); await s.wait(1.8); await s.snap('torn one')
  s.log('holding', await s.eval('window.__test.holding'), 'lines', await s.eval('window.__test.pages.known(0).length'))
}
