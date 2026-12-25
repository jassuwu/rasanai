import type { Shot } from '../../tools/shot'

/**
 * Title, the room, one attempt from the first catch to nothing, then the one that comes.
 * The world is stopped while a picture is taken: at the peak a slow screenshot would otherwise cost the whole sneeze.
 */
export default async (s: Shot) => {
  const real = process.argv.some((a) => ['--real', '--audio', '--gpu'].includes(a))
  const T = (f: string) => s.eval<any>(f)
  const state = () => T(`(() => { const n = __test.n; return { p: +n.p.toFixed(2), edge: +n.edge.toFixed(1), climbing: n.climbing, last: n.last, losses: n.losses } })()`)
  const at = async (name: string, seconds: number) => {
    if (real) { await s.wait(seconds); await s.snap(name) } else { await T(`__test.freeze(true); __test.run(${seconds})`); await s.wait(0.4); await s.snap(name) }
  }
  await s.move(0.5, 0.5, 0)
  await s.wait(1.4); await s.snap('title')
  await s.begin(); await s.wait(1.2); await s.snap('room')
  await s.move(0.88, 0.2, 0.7); await s.wait(0.5); await s.snap('window')
  await s.move(0.12, 0.4, 0.7); await s.wait(0.5); await s.snap('left')
  await s.move(0.5, 0.86, 0.6); await s.wait(0.5); await s.snap('book')
  await s.move(0.5, 0.5, 0.6); await s.wait(0.4)

  await s.down()
  await at('ah', 1.2); await at('ahh', 0.8); await at('AHHH', 0.8); await at('there it is', 0.7)
  for (let i = 0; i < 60; i++) { const x = await state(); if (!x.climbing || (x.last && x.p < 0.5)) break; if (real) await s.wait(0.2); else await T('__test.run(0.2)') }
  s.log('went', JSON.stringify(await state()))
  await at('gone', 0.25); await s.up(); await at('looked at', 0.9); await at('nothing', 3)

  await T('__test.real()')
  await at('catch', 1.05); await at('it comes', 0.4)
  // from here on by the clock of the sneeze itself: seconds since the air went out
  const after = async (name: string, t: number) => {
    if (real) for (;;) { const b = await T('__test.now().blast'); if (b < 90 && b >= t) break; await s.wait(0.04) }
    else { await T(`(async () => { for (let i = 0; i < 2400; i++) { const b = __test.now().blast; if (b < 90 && b >= ${t} - 0.004) break; await __test.run(1 / 60) } })()`); await s.wait(0.3) }
    await s.snap(name)
  }
  await after('jolt', 0.05); await after('everything hangs', 0.9); await after('it comes down', 2.6)
  await after('pigeon', 6.1); await after('it thinks about it', 11); await after('and goes', 14.4)
  await after('last page', 17); await after('bless you', 24); await after('back to reading', 50)
  await T('__test.freeze(false)')
}
