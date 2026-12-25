/**
 * Where the heavy files are. Nearly everything a visitor downloads is pictures, models and sounds, and the plan the pages
 * are on counts every byte. So a published page looks for them on a host that does not count. Before any of our code runs
 * it has asked that host whether it is there and holds the same files (tools/ship.ts); if not, this is empty and
 * the copies next to the page do. In development it is always empty.
 *
 * It can be several addresses of the same host, with spaces between them: Safari is faster that way.
 */
const far: string[] = ((globalThis as any).__files || '').split(' ')

/** The address to load `/lib/…`, `/hub/…` or `/worlds/…` from, always the same one for the same file. Anything that already has a host stays as it is. */
export function file(path: string) {
  if (path[0] !== '/' || path[1] === '/') return path
  // This start shares the worlds' files out over six addresses more evenly than any other I tried.
  let n = 33780
  if (far.length > 1) for (let i = 0; i < path.length; i++) n = Math.imul(n ^ path.charCodeAt(i), 16777619)
  return far[(n >>> 0) % far.length] + path
}
