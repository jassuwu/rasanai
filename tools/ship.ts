// What `bun run build` does besides bundling: leaves out the parts of the library nobody uses, writes the cards that show
// when somebody sends a link, and tells every page where the heavy files are.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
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

/** Everything a page loads after itself: the used part of the library, the worlds' own files and the front page's pictures. */
export const HEAVY = /^(lib|worlds|hub)\//

/**
 * What a page asks before it loads anything: does the host have the files of my version? The answer is the address to load them
 * from (src/core/files.ts), or nothing.
 *
 * Safari's engine gets about 5 MB a second out of one connection to Cloudflare, where Vercel gives it 40. Cloudflare answers
 * at five more ports, each with a connection of its own, so there it asks at all of them and the files are shared out. A port that
 * somebody's network does not let through is left out.
 */
const question = (host: string, version: string) => `self.__asked = (async () => {
  try {
    if (Date.now() - sessionStorage.near < 6e5) return ''
  } catch {}
  try {
    const at = (port) => '${host}' + port + '/${version}', main = at('')
    const ask = (at) => fetch(at + '/version.txt', { cache: 'no-store', signal: AbortSignal.timeout(2500) }).then((r) => r.text()).then((v) => v === '${version}' ? at : '')
    const more = /AppleWebKit(?!.*Chrome)/.test(navigator.userAgent) ? [':8443', ':2053', ':2083', ':2087', ':2096'].map((port) => ask(at(port)).catch(() => '')) : []
    if (!(await ask(main))) return ''
    const late = new Promise((ok) => setTimeout(ok, 300, ''))
    return [main, ...(await Promise.all(more.map((m) => Promise.race([m, late])))).map((at) => at || main)].join(' ')
  } catch { return '' }
})()`

/**
 * `site` is where the pages will be. `files` is a host that has the heavy files too (tools/files.ts puts them there). Each page
 * asks it for its version first and starts when it knows. Another version, no answer or no host at all: then the pages use the
 * copies beside them, so a page never meets files it was not built with.
 */
export function ship({ site, files }: { site: string; files?: string }): Plugin {
  const seen: { id: string; code: string }[] = []
  let pub = '', out = ''
  let list: string[] | undefined, version: string | undefined
  /** What goes along with the pages. Known once every module has been read. */
  const along = () => (list ??= [
    ...used(seen).map((path) => 'lib/' + path),
    ...(readdirSync(pub, { recursive: true }) as string[]).filter((path) => !path.startsWith('lib') && !/(^|\/)\./.test(path) && statSync(join(pub, path)).isFile()),
  ].sort())
  const stamp = () => {
    if (!version) {
      const h = createHash('sha256')
      for (const path of along()) if (HEAVY.test(path)) h.update(path + '\0').update(createHash('sha256').update(readFileSync(join(pub, path))).digest())
      version = h.digest('hex').slice(0, 16)
    }
    return version
  }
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
      // The question goes out before anything else is loaded, so its answer is usually there before our code is.
      // If a file is missing there after all, the page starts once more with its own copies and stays with them for ten minutes.
      const ask = files && html.replace(/<script type="module"[^>]* src="([^"]+)"><\/script>/, (_, src) => `<link rel="modulepreload" crossorigin href="${src}">\n  <script type="module">self.__files = await self.__asked; await import(${JSON.stringify(src)}).catch((e) => { if (!self.__files) throw e; console.error(e); sessionStorage.near = Date.now(); location.reload() })</script>`)
      const asked = !!ask && ask !== html
      if (files && !asked && /<script[^>]*type="module"/.test(html)) throw new Error(`ship: ${path} starts in a way this does not know, so it would not look for its files at ${files}`)
      return {
        html: ask || html,
        tags: [
          ...(asked ? [{ tag: 'script', children: question(files, stamp()), injectTo: 'head-prepend' as const }] : []),
          ...(card ? [{ tag: 'meta', attrs: { name: 'description', content: `${title}. ${about}` } }] : []),
          ...Object.entries(meta).map(([property, content]) => ({ tag: 'meta', attrs: { property, content } })),
          { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
        ],
      }
    },
    writeBundle() {
      let bytes = 0, lib = 0
      for (const path of along()) {
        const from = join(pub, path), to = join(out, path), size = statSync(from).size
        mkdirSync(dirname(to), { recursive: true })
        copyFileSync(from, to)
        bytes += size
        if (path.startsWith('lib/')) lib += size
      }
      writeFileSync(join(out, 'version.txt'), stamp())
      console.log(`${mb(bytes)} besides the code, ${mb(lib)} of it library. Heavy files: ${stamp()}, ${files ? 'looked for at ' + files : 'beside the pages'}`)
    },
  }
}
