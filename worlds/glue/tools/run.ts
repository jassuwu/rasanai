// tools/shot.ts on one bundled file instead of the whole site, for when the machine is too busy to start one.
//   bun worlds/glue/tools/run.ts [script] [flags]      the little server lives exactly as long as this does
//   PROD=1 in front gives what players get, without the hooks
import { existsSync } from 'node:fs'
import { join, normalize } from 'node:path'

const root = join(import.meta.dirname, '../../..'), here = join(root, 'worlds/glue')
async function bundle() {
  const b = await Bun.build({ entrypoints: [join(here, 'main.ts')], target: 'browser', format: 'esm', sourcemap: 'none' })
  if (!b.success) { console.error(b.logs.join('\n')); process.exit(1) }
  return (await b.outputs[0].text()).replaceAll('import.meta.env', `({ BASE_URL: "/", DEV: ${!process.env.PROD} })`).replaceAll('import.meta.hot', 'undefined')
}
const page = await Bun.file(join(here, 'index.html')).text()
const first = await bundle()
const server = Bun.serve({
  port: 0, hostname: '127.0.0.1',
  async fetch(q) {
    const path = normalize(decodeURIComponent(new URL(q.url).pathname))
    if (path === '/worlds/glue/') return new Response(page, { headers: { 'content-type': 'text/html' } })
    // Built again when the page asks, so work done while waiting in the queue counts.
    if (path === '/worlds/glue/main.ts') return new Response(await bundle(), { headers: { 'content-type': 'text/javascript' } })
    for (const f of [join(root, 'public', path), join(root, path)]) if (existsSync(f)) return new Response(Bun.file(f))
    return new Response('no', { status: 404 })
  },
})
console.log(`bundled ${(first.length / 1e6).toFixed(1)} MB, ${new Date().toTimeString().slice(0, 5)}`)
let out = 1
for (let k = 0; k < 3; k++) {
  const p = Bun.spawn(['bun', 'tools/shot.ts', 'glue', ...process.argv.slice(2), '--base', `http://127.0.0.1:${server.port}`], { cwd: root, stdout: 'pipe', stderr: 'inherit' })
  let said = ''
  for await (const c of p.stdout) { const s = new TextDecoder().decode(c); said += s; process.stdout.write(s) }
  out = await p.exited
  // Only a page that never opened is worth another try; anything else is a finding.
  if (!/BROKE: (goto|waitForFunction: Timeout 120000)/.test(said)) break
}
process.exit(out)
