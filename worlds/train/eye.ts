/**
 * The visitor's camera, if they say yes. Pictures go from the camera to a worker in this same page, twenty-one points
 * come back, and the picture is closed. The worker is not able to send anything anywhere: see the top of it.
 */
export interface Seen {
  /** Wrist, metres, +x to the person's right, +y up, from the middle of the picture. */
  x: number
  y: number
  /** 63 numbers in palm lengths, wrist at zero, always as a right hand. +x the person's left, +y up, +z toward the camera. */
  hand: Float32Array
}
export interface FromWorker { ready?: true; failed?: string; image?: Float32Array; world?: Float32Array; left?: boolean; none?: true }

export async function openEye(found: (s: Seen | null) => void): Promise<{ close(): void } | null> {
  if (!navigator.mediaDevices?.getUserMedia) return null
  let stream: MediaStream
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: 'user', frameRate: { ideal: 30 } } }) } catch { return null }
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = stream
  try { await video.play() } catch {}
  // Only now is anything of the hand model fetched, and from this site.
  const worker = new Worker(new URL('./eye.worker.ts', import.meta.url), { type: 'module' })
  let busy = true, open = true
  const hand = new Float32Array(63)
  const seen: Seen = { x: 0, y: 0, hand }
  let scale = 0.6
  const started = new Promise<boolean>((done) => {
    worker.onerror = () => done(false)
    setTimeout(() => done(false), 60e3)
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data
      if (m.ready) { busy = false; done(true); return }
      if (m.failed) { done(false); return }
      busy = false
      if (!m.image || !m.world) { found(null); return }
      const aspect = video.videoWidth / Math.max(1, video.videoHeight)
      const W = m.world, I = m.image
      const palm = Math.hypot(W[27] - W[0], W[28] - W[1], W[29] - W[2]) || 0.095
      const drawn = Math.hypot((I[27] - I[0]) * aspect, I[28] - I[1], (I[29] - I[2]) * aspect)
      if (drawn > 0.02) scale += (0.095 / drawn - scale) * 0.15
      // The picture is not mirrored: its right is the person's left.
      seen.x = -(I[0] - 0.5) * aspect * scale
      seen.y = -(I[1] - 0.5) * scale
      const flip = m.left ? -1 : 1
      for (let i = 0; i < 21; i++) {
        hand[i * 3] = ((W[i * 3] - W[0]) / palm) * flip
        hand[i * 3 + 1] = -(W[i * 3 + 1] - W[1]) / palm
        hand[i * 3 + 2] = -(W[i * 3 + 2] - W[2]) / palm
      }
      found(seen)
    }
  })
  worker.postMessage({ base: new URL(`${import.meta.env.BASE_URL}worlds/train/hands/`, location.href).href })
  const next = () => {
    if (!open) return
    const go = async () => {
      if (!open) return
      if (!busy && !document.hidden && video.readyState >= 2) {
        busy = true
        try { const picture = await createImageBitmap(video); worker.postMessage({ picture, at: performance.now() }, [picture]) } catch { busy = false }
      }
      next()
    }
    // Some browsers stop announcing frames of a video that nobody can see, so there is a clock as well.
    let gone = false
    const once = () => { if (!gone) { gone = true; clearTimeout(clock); void go() } }
    const clock = setTimeout(once, 70)
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(once)
  }
  const close = () => { open = false; for (const t of stream.getTracks()) t.stop(); worker.terminate(); video.srcObject = null }
  if (!(await started)) { close(); return null }
  next()
  addEventListener('pagehide', close, { once: true })
  return { close }
}
