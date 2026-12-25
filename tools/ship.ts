// What `bun run build` does besides bundling: leaves out the parts of the library nobody uses, and writes the cards
// that show when somebody sends a link.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { Plugin } from 'vite'

const ROOT = resolve(import.meta.dirname, '..'), LIB = join(ROOT, 'public/lib')
const MAPS = ['diff', 'nor', 'arm', 'disp']
const mb = (n: number) => (n / 1e6).toFixed(0) + ' MB'
/** These name library things but load smaller copies of their own from public/worlds. */
const OWN_COPIES = /worlds\/(match\/|lift\/places|cement\/light)/

/** Everything in public/lib that a shipped file asks for by name. */
export function used(files: Iterable<{ id: string; code: string }>): string[] {
  const words = new Set<string>(), relief = new Set<string>(), out: string[] = []
  for (const { id, code } of files) {
    // the generated catalogues name everything, and three.js is never the one asking
    if (id.endsWith('.gen.ts') || id.includes('/node_modules/') || OWN_COPIES.test(id)) continue
    const height = code.includes('displacement')
    for (const [, a, b, c] of code.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g)) {
      // Names also come as 'helen omar ines'.split(' ') or inside an address.
      for (const [word] of (a ?? b ?? c ?? '').matchAll(/[\w-]+/g)) { words.add(word); if (height) relief.add(word) }
    }
  }
  const has = (path: string) => { if (existsSync(join(LIB, path))) out.push(path) }
  for (const file of readdirSync(join(LIB, 'models'))) if (file.endsWith('.glb') && words.has(file.slice(0, -4))) has('models/' + file)
  for (const file of readdirSync(join(LIB, 'hdri'))) if (file.endsWith('.hdr') && words.has(file.slice(0, -4))) has('hdri/' + file)
  for (const id of readdirSync(join(LIB, 'surfaces'))) if (words.has(id)) for (const map of MAPS) if (map !== 'disp' || relief.has(id)) has(`surfaces/${id}/${map}.webp`)
  // People are often drawn from the whole list by chance, sounds are asked for by family, hands are always needed.
  for (const dir of ['people', 'audio', 'hand']) for (const file of readdirSync(join(LIB, dir))) if (!file.startsWith('.')) has(`${dir}/${file}`)
  return out
}

export function ship(site: string): Plugin {
  const seen: { id: string; code: string }[] = []
  let pub = '', out = ''
  return {
    name: 'ship',
    apply: 'build',
    config: () => ({ build: { copyPublicDir: false } }),
    configResolved(c) { pub = c.publicDir; out = resolve(c.root, c.build.outDir) },
    transform: { order: 'pre', handler(code, id) { if (/\.[jt]s(\?|$)/.test(id)) seen.push({ id: id.split('?')[0], code }) } },
    transformIndexHtml(html, { path }) {
      const slug = /^\/worlds\/([^/]+)\//.exec(path)?.[1]
      const card = slug ? JSON.parse(readFileSync(join(ROOT, 'worlds', slug, 'meta.json'), 'utf8')) as { name: string; line: string } : null
      const title = card?.name ?? 'rasanai', about = card ? card.line : 'delightful tamil experiences. twenty-two small feelings, each one a place you can go'
      const meta = { 'og:title': title, 'og:description': about, 'og:type': 'website', 'og:url': site + (slug ? `/worlds/${slug}/` : '/'), 'og:image': site + (slug ? `/worlds/${slug}/poster.jpg` : '/hub/card.jpg') }
      return {
        html,
        tags: [
          ...(card ? [{ tag: 'meta', attrs: { name: 'description', content: `${title}. ${about}` } }] : []),
          ...Object.entries(meta).map(([property, content]) => ({ tag: 'meta', attrs: { property, content } })),
          { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
        ],
      }
    },
    writeBundle() {
      let bytes = 0
      const copy = (from: string, to: string) => { mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); bytes += statSync(from).size }
      for (const path of used(seen)) copy(join(LIB, path), join(out, 'lib', path))
      const lib = bytes
      for (const entry of readdirSync(pub)) if (entry !== 'lib' && !entry.startsWith('.')) cpSync(join(pub, entry), join(out, entry), { recursive: true, filter: (f) => !f.endsWith('.DS_Store') })
      console.log(`library: ${mb(lib)} shipped`)
    },
  }
}
