import { statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json', map: 'application/json', txt: 'text/plain; charset=utf-8', svg: 'image/svg+xml', png: 'image/png',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff',
  ttf: 'font/ttf', wasm: 'application/wasm', glb: 'model/gltf-binary', gltf: 'model/gltf+json', hdr: 'image/vnd.radiance',
  ktx2: 'image/ktx2', bin: 'application/octet-stream', task: 'application/octet-stream', mp3: 'audio/mpeg', ogg: 'audio/ogg',
  opus: 'audio/ogg', m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac', mp4: 'video/mp4', webm: 'video/webm',
}

/** Files from the build folder, with revalidation and single byte ranges. */
export function serveStatic(root: string, req: Request, pathname: string): Response {
  const notFound = () => new Response('not found', { status: 404 })
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('method not allowed', { status: 405 })
  let path: string
  try {
    path = decodeURIComponent(pathname)
  } catch {
    return notFound()
  }
  if (path.includes('\0') || path.includes('\\') || path.split('/').some((s) => s.startsWith('.'))) return notFound()
  const base = resolve(root)
  let file = join(base, path)
  if (file !== base && !file.startsWith(base + sep)) return notFound()
  let stat
  try {
    stat = statSync(file)
    if (stat.isDirectory()) {
      // The extra slash is collapsed so a redirect can never leave this host.
      if (!path.endsWith('/')) return new Response(null, { status: 301, headers: { Location: pathname.replace(/^\/+/, '/') + '/' } })
      stat = statSync((file = join(file, 'index.html')))
    }
  } catch {
    return notFound()
  }
  const size = stat.size
  const etag = `"${size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`
  const type = TYPES[file.slice(file.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream'
  const headers: Record<string, string> = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    ETag: etag,
    // Vite puts a content hash in every name under assets/.
    'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : type.startsWith('text/html') ? 'no-cache' : 'public, max-age=3600',
  }
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers })

  let start = 0
  let end = size - 1
  let status = 200
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '')
  const ifRange = req.headers.get('if-range')
  if (range && (range[1] || range[2]) && (!ifRange || ifRange === etag)) {
    if (range[1]) {
      start = Number(range[1])
      if (range[2]) end = Math.min(end, Number(range[2]))
    } else start = Math.max(0, size - Number(range[2]))
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
    status = 206
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  }
  headers['Content-Length'] = String(end - start + 1)
  const body = req.method === 'HEAD' ? null : status === 206 ? Bun.file(file).slice(start, end + 1) : Bun.file(file)
  return new Response(body, { status, headers })
}
