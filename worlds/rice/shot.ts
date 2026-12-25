import type { Shot } from '../../tools/shot'

/** Pictures take time to save, and the scene must not run on while they do. */
const snap = async (s: Shot, name: string) => {
  await s.eval('void(__test.hold = true)')
  await s.snap(name)
  await s.eval('void(__test.hold = false)')
}
const wriggle = async (s: Shot, times: number) => {
  for (let i = 0; i < times; i++) { await s.move(0.54, 0.54, 0.16); await s.move(0.46, 0.52, 0.16) }
}

export default async (s: Shot) => {
  await s.wait(0.6)
  await snap(s, 'title')
  await s.begin()
  await s.eval(`document.querySelector('.title').style.display = 'none'`)
  await s.move(0.5, 0.52, 0.2)
  await s.wait(1.6)
  await snap(s, 'over')

  // down, through the crust, past the wrist
  await s.down(); await s.wait(0.2); await snap(s, 'touch')
  await s.wait(0.2); await snap(s, 'give')
  await wriggle(s, 7); await snap(s, 'deep')
  await s.up(); await s.wait(0.6); await snap(s, 'rising')
  await s.wait(1.4); await snap(s, 'left behind')

  // a handful
  await s.down(); await s.wait(1); await s.up(); await s.wait(0.1); await s.down()
  await s.wait(1.9); await snap(s, 'handful')
  await s.up(); await s.wait(1); await snap(s, 'pouring')
  await s.wait(3.4); await snap(s, 'cone')

  // what is at the bottom
  await s.eval('void(__test.arm.thing.ready = true)')
  await s.down(); await wriggle(s, 9); await snap(s, 'found')
  await s.up(); await s.wait(2.2); await snap(s, 'closed on it')
  await s.wait(2.2); await snap(s, 'brass')
  await s.down(); await s.wait(0.1); await s.up(); await s.wait(1); await snap(s, 'put back')
}
