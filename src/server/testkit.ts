import { start, type Options } from './app.ts'

export const boot = (o: Options = {}) => start({ port: 0, db: ':memory:', dist: '/nonexistent', ...o })

export const secretFor = (n: number) => n.toString(16).padStart(32, '0')

export async function until<T>(f: () => T, ms = 4000): Promise<NonNullable<T>> {
  const end = Date.now() + ms
  for (;;) {
    const v = f()
    if (v) return v as NonNullable<T>
    if (Date.now() > end) throw new Error('timed out')
    await Bun.sleep(10)
  }
}

/** A bare socket client that records every frame. */
export async function raw(url: string, n: number, hello: Record<string, unknown> | null = {}, headers?: Record<string, string>) {
  const ws = new WebSocket(url.replace('http', 'ws') + '/ws', headers ? ({ headers } as any) : undefined)
  const frames: any[] = []
  let closed = 0
  ws.onmessage = (e) => frames.push(JSON.parse(String(e.data)))
  ws.onclose = (e) => (closed = e.code)
  await new Promise<void>((ok, no) => { ws.onopen = () => ok(); ws.onerror = () => no(new Error('refused')) })
  const send = (f: unknown) => ws.send(typeof f === 'string' ? f : JSON.stringify(f))
  if (hello) {
    send({ t: 'hello', world: 'test', secret: secretFor(n), auto: true, ...hello })
    await until(() => frames.find((f) => f.t === 'welcome' || f.t === 'full') || closed)
  }
  return { ws, frames, send, closed: () => closed, of: (t: string) => frames.filter((f) => f.t === t), welcome: () => frames.find((f) => f.t === 'welcome') }
}
