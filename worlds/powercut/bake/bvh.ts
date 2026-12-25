// Binned SAH tree over loose triangles. Nodes are 8 floats: min, left or first, max, count.
export function buildBvh(tri: Float32Array, count: number) {
  const order = new Uint32Array(count)
  const cen = new Float32Array(count * 3)
  const lo = new Float32Array(count * 3)
  const hi = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    order[i] = i
    for (let a = 0; a < 3; a++) {
      const p = tri[i * 9 + a], q = tri[i * 9 + 3 + a], r = tri[i * 9 + 6 + a]
      lo[i * 3 + a] = Math.min(p, q, r)
      hi[i * 3 + a] = Math.max(p, q, r)
      cen[i * 3 + a] = (lo[i * 3 + a] + hi[i * 3 + a]) / 2
    }
  }
  const nodes = new Float32Array(count * 2 * 8)
  const ints = new Uint32Array(nodes.buffer)
  let used = 1
  const BINS = 16
  const stack = [[0, 0, count]]
  const area = (b: Float32Array, o: number) => {
    const x = b[o + 3] - b[o], y = b[o + 4] - b[o + 1], z = b[o + 5] - b[o + 2]
    return x < 0 ? 0 : x * y + y * z + z * x
  }
  const box = new Float32Array(BINS * 6), num = new Uint32Array(BINS)
  const right = new Float32Array(BINS)
  const acc = new Float32Array(6)
  const reset = (b: Float32Array, o: number) => { b[o] = b[o + 1] = b[o + 2] = Infinity; b[o + 3] = b[o + 4] = b[o + 5] = -Infinity }
  const grow = (b: Float32Array, o: number, i: number) => {
    for (let a = 0; a < 3; a++) { b[o + a] = Math.min(b[o + a], lo[i * 3 + a]); b[o + 3 + a] = Math.max(b[o + 3 + a], hi[i * 3 + a]) }
  }
  const join = (b: Float32Array, o: number, c: Float32Array, p: number) => {
    for (let a = 0; a < 3; a++) { b[o + a] = Math.min(b[o + a], c[p + a]); b[o + 3 + a] = Math.max(b[o + 3 + a], c[p + 3 + a]) }
  }
  while (stack.length) {
    const [n, first, len] = stack.pop()!
    reset(acc, 0)
    let c0 = [Infinity, Infinity, Infinity], c1 = [-Infinity, -Infinity, -Infinity]
    for (let k = first; k < first + len; k++) {
      const i = order[k]
      grow(acc, 0, i)
      for (let a = 0; a < 3; a++) { c0[a] = Math.min(c0[a], cen[i * 3 + a]); c1[a] = Math.max(c1[a], cen[i * 3 + a]) }
    }
    for (let a = 0; a < 3; a++) { nodes[n * 8 + a] = acc[a]; nodes[n * 8 + 4 + a] = acc[3 + a] }
    const whole = area(acc, 0)
    let best = len * whole, axis = -1, cut = 0
    if (len > 2) for (let a = 0; a < 3; a++) {
      const w = c1[a] - c0[a]
      if (w < 1e-7) continue
      num.fill(0)
      for (let b = 0; b < BINS; b++) reset(box, b * 6)
      for (let k = first; k < first + len; k++) {
        const i = order[k], b = Math.min(BINS - 1, Math.floor(((cen[i * 3 + a] - c0[a]) / w) * BINS))
        num[b]++
        grow(box, b * 6, i)
      }
      reset(acc, 0)
      let m = 0
      for (let b = BINS - 1; b > 0; b--) { join(acc, 0, box, b * 6); m += num[b]; right[b] = m ? area(acc, 0) * m : 0 }
      reset(acc, 0)
      m = 0
      for (let b = 0; b < BINS - 1; b++) {
        join(acc, 0, box, b * 6)
        m += num[b]
        const cost = (m ? area(acc, 0) * m : 0) + right[b + 1] + whole * 0.6
        if (m && m < len && cost < best) { best = cost; axis = a; cut = b }
      }
    }
    if (axis < 0 && len > 8) { axis = 3 }
    if (axis < 0) { ints[n * 8 + 3] = first; ints[n * 8 + 7] = len; continue }
    let i = first, j = first + len - 1
    if (axis === 3) i = first + (len >> 1)
    else {
      const w = c1[axis] - c0[axis]
      while (i <= j) {
        const b = Math.min(BINS - 1, Math.floor(((cen[order[i] * 3 + axis] - c0[axis]) / w) * BINS))
        if (b <= cut) i++
        else { const t = order[i]; order[i] = order[j]; order[j] = t; j-- }
      }
    }
    const L = used
    used += 2
    ints[n * 8 + 3] = L
    ints[n * 8 + 7] = 0
    stack.push([L, first, i - first], [L + 1, i, first + len - i])
  }
  return { nodes: nodes.subarray(0, used * 8), order }
}
