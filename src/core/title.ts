import '@fontsource-variable/karla/wght.css'
import './title.css'
import { audio } from './audio.ts'
import type { Stage } from './stage.ts'

export interface TitleOptions {
  /** Finishes the sentence. "peeling glue off your hand" */
  name: string
  /** What to do, in one plain line. "find an edge and pull, slowly" */
  line: string
  /** The button. A verb from this world: "sit down", "strike it". */
  enter?: string
  /** One more line under it, only for something the visitor must know first: camera, microphone, headphones. */
  note?: string
  /** A pale scene behind the words. */
  light?: boolean
  /** Seconds the scene takes to fade in behind the title. */
  fadeIn?: number
  /** How bright the scene is behind the title, 0..1. */
  behind?: number
}

export interface Title {
  /** Resolves on the click that lets sound start. */
  begun: Promise<void>
  /** A quiet caption, low on the screen. An empty string clears it. */
  say(text: string, seconds?: number): void
  /** A small standing note in the corner: how many people are here. Empty clears it. */
  note(text: string): void
  /** A plain button in the same voice, for the rare choice. Resolves when pressed. */
  ask(...options: string[]): Promise<string>
  root: HTMLElement
}

export function title(stage: Stage, o: TitleOptions): Title {
  const root = document.createElement('div')
  root.className = 'title' + (o.light ? ' light' : '')
  root.innerHTML = `
    <a class="back" href="/#${stage.slug}" aria-label="back to all of them"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5"/></svg></a>
    <button class="sound" type="button" aria-pressed="false" aria-label="sound"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 8v4h2.7L10 15.2V4.8L6.2 8z"/><path class="on" d="M12.6 7.4a3.6 3.6 0 0 1 0 5.2M14.8 5.2a6.8 6.8 0 0 1 0 9.6"/><path class="off" d="m13 8 4 4m0-4-4 4"/></svg></button>
    <div class="card"><h1></h1><p class="line"></p><button class="enter" type="button"></button><p class="aside"></p></div>
    <p class="say" role="status"></p><p class="note"></p><div class="ask"></div>`
  const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!
  q('h1').textContent = o.name
  q('.line').textContent = o.line
  q('.enter').textContent = o.enter ?? 'go in'
  q('.aside').textContent = o.note ?? ''
  document.title = o.name
  document.body.append(root)

  const sound = q<HTMLButtonElement>('.sound')
  let muted = false
  try { muted = localStorage.getItem('muted') === '1' } catch {}
  const setMuted = (v: boolean) => {
    muted = v
    audio.mute(v)
    sound.setAttribute('aria-pressed', String(v))
    root.classList.toggle('muted', v)
    try { localStorage.setItem('muted', v ? '1' : '0') } catch {}
  }
  setMuted(muted)
  sound.onclick = () => setMuted(!muted)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.metaKey && !e.ctrlKey) setMuted(!muted)
    if (e.code === 'Escape') location.href = '/#' + stage.slug
  })

  // The chrome gets out of the way while someone is inside.
  let idle = 0
  const wake = () => { root.classList.remove('idle'); clearTimeout(idle); idle = window.setTimeout(() => root.classList.add('idle'), 2600) }
  window.addEventListener('pointermove', wake, { passive: true })

  stage.look({ fade: 1 - (o.behind ?? 0.72) }, o.fadeIn ?? 1.6)
  requestAnimationFrame(() => root.classList.add('shown'))

  // The button is in the corner. Without this everybody's first look would be down there and not at the place.
  stage.steer = 0.2
  const letGo = () => {
    let from = -1
    const moved = (e: PointerEvent) => { if (from < 0 && (e.type === 'pointerdown' || Math.abs(e.movementX) + Math.abs(e.movementY) > 0)) from = stage.time }
    window.addEventListener('pointermove', moved, { passive: true })
    window.addEventListener('pointerdown', moved, { passive: true })
    const stop = stage.tick((_, t) => {
      if (from < 0) return
      const k = Math.min(1, (t - from) / 1.4)
      stage.steer = 0.2 + 0.8 * k * k * (3 - 2 * k)
      if (k < 1) return
      stop()
      window.removeEventListener('pointermove', moved)
      window.removeEventListener('pointerdown', moved)
    }, 80)
  }

  const probe = (window as any).__stage
  const begun = new Promise<void>((done) => {
    const go = async () => {
      if (root.classList.contains('begun')) return
      root.classList.add('begun')
      stage.look({ fade: 0 }, 1.4)
      letGo()
      await audio.start()
      if (probe) probe.begun = true
      wake()
      done()
      stage.canvas.focus()
    }
    q<HTMLButtonElement>('.enter').onclick = go
    window.addEventListener('keydown', (e) => { if (e.code === 'Enter' || e.code === 'Space') { if (!root.classList.contains('begun')) { e.preventDefault(); go() } } })
    if (probe) probe.begin = go
  })
  stage.tick(() => audio.listen(stage.camera), 95)

  let sayTimer: (() => void) | null = null
  return {
    root, begun,
    say(text, seconds = 4) {
      const el = q('.say')
      sayTimer?.()
      if (!text) { el.classList.remove('up'); return }
      el.textContent = text
      el.classList.add('up')
      const end = stage.time + seconds
      sayTimer = stage.tick(() => { if (stage.time >= end) { el.classList.remove('up'); sayTimer?.(); sayTimer = null } })
    },
    note(text) { const el = q('.note'); if (text) el.textContent = text; el.classList.toggle('up', !!text) },
    ask(...options) {
      const box = q('.ask')
      box.replaceChildren(...options.map((t) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; return b }))
      box.classList.add('up')
      return new Promise((done) => { for (const b of box.children) (b as HTMLButtonElement).onclick = () => { box.classList.remove('up'); done(b.textContent!) } })
    },
  }
}
