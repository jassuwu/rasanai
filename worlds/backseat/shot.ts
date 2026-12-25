import type { Shot } from '../../tools/shot.ts'

/** The whole night in one go. Pictures by default, a recording with --audio, frame cost along the way with --gpu. */
export default async function (s: Shot) {
  const query = await s.eval<string>('location.search')
  if (query.includes('gpu=1')) return cost(s)
  if (!query.includes('clock=fixed')) return listen(s)

  const [w, h] = await s.eval<[number, number]>('[innerWidth, innerHeight]')
  /** Runs ahead with nothing drawn, then takes one picture. The clock stands still in between. */
  const pic = async (name: string, after: number) => { await s.eval(`__test.ahead(${after}, 14)`); await s.snap(name) }
  const look = (x: number, y: number) => s.page.mouse.move(x * w, y * h)
  const place = (way: number, rain: number) => s.eval(`__test.d.way=${way};__test.d.rain=${rain};__test.out.rebuild()`)
  const until = async (test: string) => { for (let i = 0; i < 400 && !(await s.eval(test)); i++) await s.eval('__test.ahead(0.25, 0)') }

  await s.wait(0.5); await s.snap('title')
  await look(0.5, 0.5)
  await s.begin(); await s.eval('__test.housed.then(() => 1)'); await pic('motorway', 4.6)
  for (let i = 1; i <= 5; i++) await pic('half-second-' + i, 0.3)
  await look(0.08, 0.42); await pic('window', 2)
  await look(0.45, 0.04); await pic('ceiling', 2)
  await look(0.62, 0.6); await pic('them', 1.8)
  await look(0.5, 0.5); await s.eval('__test.ahead(1.5, 0)')
  await s.down(); await pic('lids', 0.45); await pic('shut', 3.4); await s.up(); await pic('opening', 0.35); await pic('she-looks', 1.1)
  await place(0.3, 1); await pic('rain', 7)
  await place(0.345, 1); await pic('dark', 6)
  await place(0.39, 1); await pic('crossing', 13)
  await place(0.47, 1); await look(0.16, 0.3); await pic('town', 6)
  await s.down(); for (const [x, y] of [[0.17, 0.27], [0.19, 0.22], [0.22, 0.2], [0.24, 0.24], [0.22, 0.29], [0.18, 0.3]]) { await look(x, y); await s.eval('__test.ahead(0.05, 1)') } await s.up(); await pic('drawing', 0.6)
  await place(0.545, 1); await look(0.5, 0.5); await until("__test.d.lights==='red'&&__test.d.v<0.4"); await pic('red-light', 3)
  await place(0.85, 0); await pic('street', 6)
  await look(0.5, 0.5)
  await s.eval('void __test.go()'); await pic('home', 9.6)
  await until("__test.end.a.carry.state.stage==='walk'"); await pic('lifted', 0.4); await pic('sky', 1.3)
  await until('__test.end.a.carry.state.man.x<-5.6'); await pic('keys', 1)
  await until('__test.end.a.carry.state.man.x<-9.4'); await pic('hall', 0.3)
  await until('__test.end.a.carry.state.man.x<-13'); await pic('stairs', 0.3)
  await until("__test.end.a.carry.state.stage==='bed'"); await pic('laid-down', 8)
  await until("__test.end.a.carry.state.stage==='left'"); await pic('he-goes', 4)
  await until("__test.end.a.state==='bed'"); await pic('own-ceiling', 5)
}

async function listen(s: Shot) {
  const real = (seconds: number) => s.page.waitForTimeout(seconds * 1000)
  await s.begin(); await real(12)
  await s.down(); await real(6); await s.up(); await real(2)
  await s.eval('__test.d.way=0.47;__test.d.rain=1;__test.out.rebuild()'); await real(9)
  await s.eval('__test.d.way=0.9;__test.d.rain=0;__test.out.rebuild();void __test.go()')
  for (let i = 0; i < 26; i++) { await real(4); s.log(20 + 9 + (i + 1) * 4, await s.eval('__test.end.a.state+" "+__test.end.a.carry.state.stage+" "+__test.end.a.carry.state.man.x.toFixed(1)')) }
}

async function cost(s: Shot) {
  const ms = async (where: string) => s.log(where, (await s.eval<number>('__stage.gpu()')).toFixed(1), 'ms')
  await s.begin(); await s.wait(2)
  await s.eval('__test.d.way=0.47;__test.d.rain=1;__test.out.rebuild()'); await s.wait(1.5); await ms('town in the rain')
  await s.eval('__test.d.way=0.1;__test.d.rain=0;__test.out.rebuild()'); await s.wait(1.5)
}
