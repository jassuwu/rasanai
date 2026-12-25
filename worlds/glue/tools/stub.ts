// Just enough browser to run the game with no picture. Import this before anything else.
import { readFileSync } from 'node:fs'
process.env.DEV = '1'
const G = globalThis as any
const nothing: any = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : nothing), apply: () => nothing, construct: () => nothing, set: () => true })
class Ev { type: string; constructor(type: string, o: any = {}) { Object.assign(this, { button: 0, pointerId: 1, pointerType: 'mouse', pressure: 0.5, movementX: 0, movementY: 0, ...o }); this.type = type } preventDefault() {} }
class El {
  style: any = {}; width = 1024; height = 1024; on: Record<string, any[]> = {}; classList = nothing; dataset = {}
  addEventListener(t: string, f: any) { (this.on[t] ??= []).push(f) }
  removeEventListener() {}
  dispatchEvent(e: any) { for (const f of this.on[e.type] ?? []) f(e); return true }
  getContext() { return nothing } setPointerCapture() {} append() {} appendChild() {} remove() {} setAttribute() {} querySelector() { return new El() }
}
const win = new El()
Object.assign(G, {
  window: G, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, PointerEvent: Ev, location: { search: '', href: 'http://localhost/', pathname: '/' },
  matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame: () => 0,
  AudioContext: nothing, webkitAudioContext: nothing, AudioBuffer: nothing, OfflineAudioContext: nothing,
  document: Object.assign(new El(), { createElement: () => new El(), createElementNS: () => new El(), body: new El(), documentElement: new El(), head: new El(), hidden: false }),
  addEventListener: win.addEventListener.bind(win), removeEventListener() {}, dispatchEvent: win.dispatchEvent.bind(win),
})
G.fetch = async (u: string) => new Response(readFileSync('public' + String(u)))
const THREE = await import('three/webgpu')
;(THREE.TextureLoader.prototype as any).loadAsync = async () => { const t = new THREE.Texture(); (t as any).image = { width: 1024, height: 1024 }; return t }
export const canvas = new El()
