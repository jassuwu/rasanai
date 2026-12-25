/**
 * The heavy files on a host that does not count traffic. The pages look for them there first, see tools/ship.ts.
 *   bun run files:deploy        builds, and puts what dist/ holds of them on Cloudflare
 *   bun tools/files.ts check    is that what this build needs? Vercel asks after every build (vercel.json)
 */
import { execFileSync } from 'node:child_process'
import { constants, copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { HEAVY } from './ship.ts'

const root = resolve(import.meta.dirname, '..'), from = join(root, 'dist'), to = join(root, 'dist-files')
const version = readFileSync(join(from, 'version.txt'), 'utf8')

if (process.argv[2] === 'check') {
  const host = process.env.FILES
  if (!host) { console.log('no FILES set, the pages use their own copies'); process.exit() }
  let there = ''
  for (let i = 0; i < 5 && there !== version; i++) {
    if (i) await new Promise((ok) => setTimeout(ok, 3000))
    there = await fetch(`${host}/${version}/version.txt`, { cache: 'no-store', signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.text() : `status ${r.status}`), String)
  }
  if (there !== version) {
    console.error(there === 'status 404'
      ? `\n${host} does not have the pictures, models and sounds of this build, ${version}.\nRun \`bun run files:deploy\`, then build this again. The site that is up now is not touched.\n`
      : `\n${host} does not answer: ${there}.\nBuild this again later, or take FILES out of vercel.json. The site that is up now is not touched.\n`)
    process.exit(1)
  }
  console.log(`${host} has ${version} too`)
  process.exit()
}

const files = (readdirSync(from, { recursive: true }) as string[]).filter((path) => HEAVY.test(path) && !path.endsWith('.html') && statSync(join(from, path)).isFile())
// The library here is bigger than what git has of it, and Vercel only has what git has.
const tracked = new Set(execFileSync('git', ['ls-files', '-z', 'public'], { cwd: root, encoding: 'utf8' }).split('\0'))
const missing = files.filter((path) => !tracked.has('public/' + path))
if (missing.length) {
  console.error(`\nThe pages need these, but git does not have them, so the build on Vercel would be another version:\n${missing.map((path) => '  git add -f public/' + path).join('\n')}\n`)
  process.exit(1)
}

// Every version has a folder of its own and the last four stay up, so the live site keeps its files while the next one is
// built, and so do a page that is still open, a preview and a rollback. Equal files are only sent once.
const here = join(to, version)
rmSync(here, { recursive: true, force: true })
let bytes = 0
for (const path of files) {
  const file = join(from, path)
  mkdirSync(dirname(join(here, path)), { recursive: true })
  copyFileSync(file, join(here, path), constants.COPYFILE_FICLONE)
  bytes += statSync(file).size
}
writeFileSync(join(here, 'version.txt'), version)
const age = (name: string) => statSync(join(to, name)).mtimeMs
const kept = readdirSync(to).filter((name) => /^[0-9a-f]{16}$/.test(name)).sort((a, b) => age(b) - age(a)).slice(0, 4)
for (const name of readdirSync(to)) if (!kept.includes(name)) rmSync(join(to, name), { recursive: true, force: true })
writeFileSync(join(to, '_headers'), '/*\n  Access-Control-Allow-Origin: *\n  X-Content-Type-Options: nosniff\n  X-Robots-Tag: noindex\n  Cache-Control: public, max-age=86400, stale-while-revalidate=2592000\n')
console.log(`${files.length} files, ${(bytes / 1e6).toFixed(0)} MB, version ${version}, in dist-files/ with ${kept.length - 1} before it`)
