import { file } from '@core/files'
import { late } from './late.ts'
import { bySlug, manifest, visited, worlds, type World } from './worlds.ts'

export interface Handlers {
  enter(slug: string): void
  focus(slug: string | null): void
  press(x: number, y: number, slug?: string): void
  neighbour(slug: string | null, dx: number, dy: number): string | null
  returned(slug: string): void
}

/** Everything that is really HTML: one sentence, and a list of links that sit exactly on their windows. */
export function page() {
  const root = document.documentElement
  const what = document.querySelector<HTMLElement>('.what')!
  const links = new Map([...document.querySelectorAll<HTMLAnchorElement>('.worlds a')].map((a) => [a.dataset.slug!, a]))
  let h: Handlers | null = null
  let going: World | null = null
  const hello = what.textContent!.trim()
  let shown = hello
  let clear = 0
  let warm = 0
  const fetched = new Set<string>()
  let live = false
  let ahead: HTMLScriptElement | null = null

  for (const [slug, a] of links) {
    const w = bySlug.get(slug)
    if (!w) continue
    a.querySelector('span')!.textContent = w.name
    a.style.setProperty('--light', w.light)
    a.classList.toggle('been', visited.has(slug))
    // The street is a still picture for its first second or two, and already answers.
    a.addEventListener('pointerenter', () => { if (!live) ui.say(w) })
    a.addEventListener('pointerleave', () => { if (!live) ui.say(null) })
  }

  function swap(text: string) {
    if (text === shown) return
    shown = text
    const old = what.querySelector<HTMLElement>('span:not(.gone)')
    const next = document.createElement('span')
    next.textContent = text
    next.className = 'new'
    if (old) { old.className = 'gone'; setTimeout(() => old.remove(), 260) }
    what.append(next)
    requestAnimationFrame(() => requestAnimationFrame(() => next.classList.remove('new')))
  }

  window.addEventListener('pointermove', (e) => { if (!live) ui.hand = { x: (e.clientX / innerWidth) * 2 - 1, y: 1 - (e.clientY / innerHeight) * 2 } }, { passive: true })

  const ui = {
    /** Where the pointer was, and what was pressed, before there was anything to press. */
    hand: null as null | { x: number; y: number },
    asked: null as null | string,
    live() { live = true; root.classList.add('live') },
    get focused() { return document.activeElement instanceof HTMLAnchorElement && document.activeElement.matches('.worlds a:focus-visible') },
    say(w: World | null) {
      clearTimeout(clear)
      root.classList.toggle('pointing', !!w)
      clearTimeout(warm)
      if (w) {
        swap(w.name)
        // Whoever looks for a moment is likely to go in, so have the door open.
        warm = window.setTimeout(() => {
          if (fetched.has(w.slug) || !import.meta.env.PROD) return
          fetched.add(w.slug)
          const l = document.createElement('link')
          l.rel = 'prefetch'; l.href = w.href
          document.head.append(l)
        }, 350)
      }
      else clear = window.setTimeout(() => swap(hello), 420)
    },
    bind(x: Handlers) {
      h = x
      for (const [slug, a] of links) {
        a.addEventListener('focus', () => { if (a.matches(':focus-visible')) h!.focus(slug) })
        a.addEventListener('blur', () => h!.focus(null))
      }
      document.addEventListener('click', (e) => {
        if (root.classList.contains('plain') || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return
        if ((e.target as Element).closest?.('.credits')) return
        const a = (e.target as Element).closest?.<HTMLAnchorElement>('.worlds a')
        e.preventDefault()
        if (!live) { if (a) { ui.asked = a.dataset.slug!; root.classList.add('asked'); a.classList.add('asked') } }
        // A link pressed with a key has no place on the screen.
        else if (a && !e.detail) h!.enter(a.dataset.slug!)
        else h!.press((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2, a?.dataset.slug)
      })
      window.addEventListener('keydown', (e) => {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
        if (!d || !live || e.metaKey || e.ctrlKey || e.altKey) return
        e.preventDefault()
        const now = document.activeElement?.matches('.worlds a') ? (document.activeElement as HTMLElement).dataset.slug! : null
        const next = h!.neighbour(now, d[0], d[1])
        if (next) links.get(next)!.focus({ preventScroll: true, focusVisible: true } as FocusOptions)
      })
      // Coming back with the browser's own button can wake this very page up again, black, where we left it.
      window.addEventListener('pageshow', (e) => { if (e.persisted) { const w = going; going = null; ahead?.remove(); h!.returned(w?.slug ?? '') } })
    },
    track(f: (slug: string, put: (x: number, y: number, w: number, h: number) => void) => void) {
      for (const [slug, a] of links) f(slug, (x, y, w, hh) => { a.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; a.style.width = w.toFixed(1) + 'px'; a.style.height = hh.toFixed(1) + 'px' })
    },
    pages(px: number) { document.querySelector<HTMLElement>('.floors')!.style.height = px + innerHeight + 'px' },
    scrolled() { const m = root.scrollHeight - innerHeight; return m > 0 ? Math.min(1, Math.max(0, scrollY / m)) : 0 },
    scrollTo(k: number) { scrollTo({ top: Math.max(0, Math.min(1, k)) * (root.scrollHeight - innerHeight), behavior: 'instant' }) },
    lit() { root.classList.add('lit') },
    leave() { root.classList.add('leaving', 'lit') },
    arrive() { root.classList.remove('leaving'); root.classList.add('lit') },
    /**
     * Has the browser open the world behind this page while we are still crossing the street, which gives it two and a
     * half seconds head start. It says so in 'door' (src/core/stage.ts).
     */
    open(w: World) {
      const can = !!HTMLScriptElement.supports?.('speculationrules') && ((navigator as any).deviceMemory ?? 8) >= 4
      const melts = 'CSSViewTransitionRule' in window
      const word = () => { try { return localStorage.getItem('door') } catch { return null } }
      const asked = performance.now()
      if (can) {
        try { localStorage.removeItem('door') } catch {}
        ahead?.remove()
        ahead = document.createElement('script')
        ahead.type = 'speculationrules'
        ahead.textContent = JSON.stringify({ prerender: [{ urls: [w.href], eagerness: 'immediate' }] })
        document.head.append(ahead)
      }
      return {
        /** Our last picture can stay up and melt into the world's first. A development server hands out styles too late for it. */
        soft: () => melts && (import.meta.env.PROD || (can && !!word())),
        async ready() {
          while (import.meta.env.DEV && can && !word() && performance.now() - asked < 6e3) await new Promise((r) => setTimeout(r, 50))
        },
      }
    },
    go(w: World) {
      going = w
      // So that the browser's own back button also brings you out of this window.
      history.replaceState(null, '', location.pathname + location.search + '#' + w.slug)
      location.href = w.href
    },
    plain() {
      root.classList.remove('dark')
      root.classList.add('plain')
      worlds.forEach((w, i) => {
        const a = links.get(w.slug)
        if (!a || !w.poster) return
        a.style.setProperty('--pane', `url(${file('/hub/windows.webp?' + manifest.version)})`)
        a.style.setProperty('--x', (i % 6) * 20 + '%')
        a.style.setProperty('--y', Math.floor(i / 6) * (100 / 3) + '%')
      })
      late((w, url) => {
        const a = links.get(w.slug)
        for (const [k, v] of [['--pane', `url(${file(url)})`], ['--fit', 'cover'], ['--x', '50%'], ['--y', '50%']]) a?.style.setProperty(k, v)
      })
      const all = [...links.values()]
      let near: HTMLElement | null = null
      const read = () => {
        // The line level with "there's a website for" is the one that finishes it.
        const y = innerHeight * 0.46
        const next = all.find((a) => { const r = a.getBoundingClientRect(); return r.top <= y && r.bottom > y }) ?? null
        if (next === near) return
        near?.classList.remove('near'); next?.classList.add('near'); near = next
      }
      window.addEventListener('scroll', read, { passive: true })
      window.addEventListener('resize', read)
      const from = links.get(decodeURIComponent(location.hash.slice(1)))
      if (from) from.scrollIntoView({ block: 'center', behavior: 'instant' })
      read()
    },
  }
  return ui
}
export type Page = ReturnType<typeof page>
