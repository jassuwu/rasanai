import type { Shot } from '../../../tools/shot'
/** How high each part of the hand hangs over the ground, for a few ways of laying it down. tip, then joint by joint to the wrist, mm. */
export default async (s: Shot) => {
  const f = (mcp: number[], pip: number, dip: number) => ({ index: { mcp: mcp[0], pip, dip, spread: 7 }, middle: { mcp: mcp[1], pip, dip, spread: 1 }, ring: { mcp: mcp[2], pip, dip, spread: -6 }, pinky: { mcp: mcp[3], pip, dip, spread: -15 }, cup: 0.0, wrist: 0 })
  const thumb = { out: 46, drop: 6, roll: 26, mcp: 2, ip: 0 }
  const tries = [18, 21, 24].flatMap((tilt) => [5, 8].flatMap((roll) => [[[-17, -18, -18, -17], -4], [[-20, -21, -20, -18], -8]].map(([m, drop]: any) => ({ pose: { ...f(m, 1, -1), thumb: { ...thumb, drop } }, tilt, roll }))))
  s.log(tries.map((t: any) => `${t.pose.index.mcp}/${t.tilt}/${t.roll}`).join('  '))
  for (const l of (await s.page.evaluate((t) => (window as any).bench.flat(t), tries)) as string[]) s.log(l)
}
