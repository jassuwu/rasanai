import type { Shot } from '../../../tools/shot'
/** Frame cost at the wet slab: bun tools/shot.ts cement worlds/cement/_study/cost.ts --gpu --size 1512x982 --dpr 2 --query hour=12.6 */
export default async (s: Shot) => {
  const cost = async (n: string) => s.log(n, ((await s.page.evaluate(() => (window as any).__stage.gpu(40))) as number).toFixed(1), 'ms')
  await cost('title')
  await s.begin(); await s.wait(4)
  await cost('kneeling')
  for (const [n, f] of [['no slab', 'o.wet'], ['no trees', 'o.tree'], ['no shadows', 'o.sun']] as const) {
    await s.page.evaluate((k) => { const t = (window as any).__test, st = t.st; if (k === 'o.wet') t.wet.visible = false; if (k === 'o.tree') t.place.root.visible = false; if (k === 'o.sun') t.light.sun.castShadow = false }, f)
    await s.wait(0.5); await cost(n)
  }
}
