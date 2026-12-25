/**
 * Where to load the worlds from: a private site and rooms server that live exactly as long as the script that asked, on
 * free ports, with an empty rooms database (set DB_PATH to keep one). `bun dev` on 5222 belongs to the person playing,
 * whose rooms and saved drawings tests must not write to. SHARED=1 uses it anyway.
 *
 *   import { site } from '../../tools/site.ts'
 *   const base = await site()      // 'http://127.0.0.1:51234'
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const SHARED = 'http://127.0.0.1:5222'
const answers = async (url: string) => { try { return (await fetch(url, { signal: AbortSignal.timeout(2500) })).ok } catch { return false } }
const freePort = () => { const l = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } }); const p = l.port; l.stop(true); return p }

let mine: Promise<string> | undefined
export function site(): Promise<string> {
  if (existsSync(join(root, 'docs/PAUSED.md'))) { console.log(readFileSync(join(root, 'docs/PAUSED.md'), 'utf8')); process.exit(3) }
  return (mine ??= (async () => {
    if (process.env.SHARED === '1' && (await answers(SHARED + '/favicon.svg'))) return SHARED
    const [port, rooms] = [freePort(), freePort()]
    const tmp = mkdtempSync(join(tmpdir(), 'taw-'))
    const log = (name: string) => Bun.file(join(tmp, name + '.log'))
    // Vite allows one server per project unless told otherwise. Several short ones side by side is the point here.
    const kids = [
      Bun.spawn(['bun', 'src/server/index.ts'], { cwd: root, env: { ...process.env, PORT: String(rooms), DB_PATH: process.env.DB_PATH ?? join(tmp, 'rooms.sqlite') }, stdout: log('rooms'), stderr: log('rooms') }),
      Bun.spawn(['node', 'node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--clearScreen', 'false', '--bypass-lock'], { cwd: root, env: { ...process.env, ROOMS_PORT: String(rooms) }, stdout: log('site'), stderr: log('site') }),
    ]
    process.on('exit', () => { for (const k of kids) k.kill(); rmSync(tmp, { recursive: true, force: true }) })
    const base = `http://127.0.0.1:${port}`
    const until = Date.now() + 90e3
    while (!(await answers(base + '/favicon.svg')) || !(await answers(base + '/api/health'))) {
      if (Date.now() > until || kids.some((k) => k.exitCode !== null)) {
        const said = ['rooms', 'site'].map((n, i) => { try { return `${n} (exit ${kids[i].exitCode}): ${readFileSync(join(tmp, n + '.log'), 'utf8').slice(-900)}` } catch { return n } })
        throw new Error('the private site did not start\n' + said.join('\n'))
      }
      await Bun.sleep(250)
    }
    return base
  })())
}
