// Pulls only the files we use from Microsoft Rocketbox (MIT) into a cache outside the repo.
//   bun tools/people/fetch.ts [id ...]
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readSync, renameSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { cast } from './cast.ts'
import { motions } from './motions.ts'

const BASE = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets'
export const CACHE = process.env.ROCKETBOX_CACHE ?? join(homedir(), '.cache/rocketbox')

const GLASSES = ['glasses_normal', 'glasses_opacity_color', 'glasses_specular']
const jobs: [url: string, file: string, optional: boolean][] = []
const only = process.argv.slice(2)
for (const c of cast) {
  if (only.length && !only.includes(c.id)) continue
  const name = c.src.split('/')[1]
  jobs.push([`${BASE}/Avatars/${c.src}/Export/${name}_facial.fbx`, `${c.id}/facial.fbx`, false])
  for (const t of ['body_color', 'body_normal', 'body_specular', 'head_color', 'head_normal', 'head_specular', 'opacity_color', ...GLASSES])
    jobs.push([`${BASE}/Avatars/${c.src}/Textures/${c.tex}_${t}.tga`, `${c.id}/${t}.tga`, t === 'opacity_color' || GLASSES.includes(t)])
}
if (!only.length || only.includes('clips'))
  for (const m of motions) jobs.push([`${BASE}/Animations/all_animations_max_motextr_${m.set ?? 'static'}/${encodeURIComponent(m.file)}.max.fbx`, `clips/${m.file}.fbx`, false])

/** A cut-off picture decodes to a face with a black top and an FBX to nonsense, so check before trusting a file. */
export function whole(path: string): boolean {
  if (!existsSync(path)) return false
  const fd = openSync(path, 'r')
  try {
    const size = fstatSync(fd).size, b = Buffer.alloc(18)
    if (size < 200) return false
    if (path.replace(/\.part$/, '').endsWith('.tga')) { readSync(fd, b, 0, 18, 0); return size >= 18 + b[0] + ((b[12] | (b[13] << 8)) * (b[14] | (b[15] << 8)) * b[16]) / 8 }
    readSync(fd, b, 0, 16, size - 16)
    return b.toString('hex', 0, 16) === 'f85a8c6adef5d97eece90ce3758f290b'
  } finally { closeSync(fd) }
}

if (import.meta.main) {
  // curl rather than fetch(): streaming many large bodies to disk stalls in bun 1.4
  const missing = () => jobs.filter(([, file]) => !whole(join(CACHE, file)))
  let want = missing()
  for (const [, file] of want) mkdirSync(dirname(join(CACHE, file)), { recursive: true })
  const asked = want.length
  for (let round = 0; round < 4 && want.length; round++) {
    const config = want.map(([url, file]) => `url = "${url}"\noutput = "${join(CACHE, file)}.part"`).join('\n')
    await Bun.spawn(['curl', '-s', '--fail', '--parallel', '--parallel-max', '8', '--retry', '3', '-K', '-'], { stdin: new Blob([config]) }).exited
    for (const [, file] of want) { const to = join(CACHE, file); if (whole(`${to}.part`)) renameSync(`${to}.part`, to) }
    want = missing()
    // some people have no loose hair or glasses; a file that began to arrive does exist
    want = want.filter(([, file, optional]) => !optional || existsSync(`${join(CACHE, file)}.part`))
  }
  for (const [url, file, optional] of want) if (!optional) console.error('missing', url)
  console.log(`${asked} asked for, cache at ${CACHE}`)
}
