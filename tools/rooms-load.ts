// bun tools/rooms-load.ts [--clients 200] [--hz 15] [--seconds 20]
// Starts its own server on a free port, fills one room, and measures what each client receives.
import { resolve } from 'node:path'

const arg = (name: string, fallback: number) => {
  const i = process.argv.indexOf('--' + name)
  return i > 0 ? Number(process.argv[i + 1]) : fallback
}
const CLIENTS = arg('clients', 200)
const HZ = arg('hz', 15)
const SECONDS = arg('seconds', 20)
const OBSERVERS = 5

const port = 20000 + Math.floor(Math.random() * 20000)
const server = Bun.spawn(['bun', resolve(import.meta.dirname, '../src/server/index.ts')], {
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DB_PATH: ':memory:' },
  stdout: 'ignore',
  stderr: 'inherit',
})
const url = `http://127.0.0.1:${port}`
for (let i = 0; ; i++) {
  if (await fetch(url + '/api/health').then((r) => r.ok, () => false)) break
  if (i > 100) throw new Error('server did not start')
  await Bun.sleep(50)
}

let measuring = false
let bytes = 0
let dropped = 0
const latency: number[] = []
const gaps: number[] = []
const changes: number[] = []

const clients = await Promise.all(Array.from({ length: CLIENTS }, (_, i) => new Promise<WebSocket>((ready, fail) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`)
  let last = 0
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', world: 'load', auto: true, secret: i.toString(16).padStart(32, '0'), state: {} }))
  ws.onerror = () => fail(new Error('connect failed'))
  ws.onclose = () => { if (measuring) dropped++ }
  ws.onmessage = (e) => {
    const text = String(e.data)
    if (text.startsWith('{"t":"welcome"')) return ready(ws)
    if (!measuring) return
    bytes += text.length
    // Parsing every frame 200 times over would measure this script, so a few clients do it for all.
    if (i >= OBSERVERS || !text.startsWith('{"t":"d"')) return
    const now = performance.now()
    if (last) gaps.push(now - last)
    last = now
    const s = JSON.parse(text).s
    let n = 0
    for (const id in s) {
      latency.push(now - s[id].t)
      n++
    }
    changes.push(n)
  }
})))

// Total processor time, because ps's %cpu lags behind a run this short.
const cpuSeconds = async () => {
  const parts = (await Bun.$`ps -o time= -p ${server.pid}`.text()).trim().split(':').map(Number)
  return parts.reduce((a, b) => a * 60 + b, 0)
}

const counts = await (await fetch(url + '/api/rooms')).json()
const timers = clients.map((ws, i) => {
  let timer: ReturnType<typeof setInterval>
  const start = setTimeout(() => {
    timer = setInterval(() => ws.send(JSON.stringify({ t: 's', s: { t: performance.now(), p: [+(Math.random() * 9).toFixed(2), 0, +(Math.random() * 9).toFixed(2)] } })), 1000 / HZ)
  }, (i / CLIENTS) * (1000 / HZ))
  return () => (clearTimeout(start), clearInterval(timer))
})

await Bun.sleep(1000)
measuring = true
const began = performance.now()
const cpuBefore = await cpuSeconds()
let rss = 0
while (performance.now() - began < SECONDS * 1000) {
  await Bun.sleep(1000)
  rss = Math.max(rss, Number(await Bun.$`ps -o rss= -p ${server.pid}`.text()))
}
const elapsed = (performance.now() - began) / 1000
const cpuPercent = Math.round((((await cpuSeconds()) - cpuBefore) / elapsed) * 100)
measuring = false
timers.forEach((stop) => stop())

const at = (list: number[], q: number) => {
  list.sort((a, b) => a - b)
  return +list[Math.min(list.length - 1, Math.floor(list.length * q))].toFixed(1)
}
console.log({
  clients: CLIENTS,
  hz: HZ,
  seconds: +elapsed.toFixed(1),
  rooms: counts.rooms,
  dropped,
  deltasPerClientPerSecond: +(gaps.length / OBSERVERS / elapsed).toFixed(1),
  peersPerDelta: at(changes, 0.5),
  gapMs: { p50: at(gaps, 0.5), p99: at(gaps, 0.99), max: at(gaps, 1) },
  latencyMs: { p50: at(latency, 0.5), p95: at(latency, 0.95), p99: at(latency, 0.99) },
  kBPerClientPerSecond: +(bytes / CLIENTS / elapsed / 1000).toFixed(1),
  serverCpuPercent: cpuPercent,
  serverRssMB: Math.round(rss / 1024),
})
clients.forEach((ws) => ws.close())
server.kill('SIGTERM')
console.log('server exit', await server.exited)
process.exit(0)
