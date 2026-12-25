import type { Finger, FingerPose, HandPose, PoseName, ThumbPose } from './types'

type Full = Required<{ [K in Finger]: K extends 'thumb' ? ThumbPose : FingerPose }> & { cup: number; wrist: number }

const f = (mcp: number, pip: number, dip: number, spread = 0): FingerPose => ({ mcp, pip, dip, spread })
const t = (out: number, drop: number, roll: number, mcp: number, ip: number): ThumbPose => ({ out, drop, roll, mcp, ip })

/** Fully closed, what curl(finger, 1) moves toward. */
export const FIST: Full = {
  thumb: t(24, 40, 62, 38, 52),
  index: f(82, 100, 58, -1), middle: f(86, 102, 60, 0), ring: f(78, 102, 60, -5), pinky: f(82, 98, 60, -12),
  cup: 0.8, wrist: 12,
}

export const POSES: Record<PoseName, Full> = {
  rest: { thumb: t(33, 24, 40, 14, 14), index: f(20, 24, 10, 3), middle: f(25, 29, 13, 0), ring: f(29, 32, 15, -3), pinky: f(31, 31, 15, -8), cup: 0.25, wrist: 6 },
  open: { thumb: t(47, 14, 28, 6, 4), index: f(5, 9, 4, 6), middle: f(7, 11, 5, 0), ring: f(9, 13, 6, -6), pinky: f(10, 14, 7, -14), cup: 0.12, wrist: 2 },
  flat: { thumb: t(30, 10, 28, 6, 2), index: f(-2, 3, 1, 2), middle: f(-1, 3, 1, 0), ring: f(-1, 3, 1, -2), pinky: f(-2, 3, 1, -5), cup: 0, wrist: 0 },
  spread: { thumb: t(62, 6, 22, 0, -6), index: f(-4, 3, 1, 16), middle: f(-4, 3, 1, 1), ring: f(-4, 3, 1, -13), pinky: f(-5, 4, 1, -29), cup: 0, wrist: 8 },
  point: { thumb: t(25, 34, 57, 26, 34), index: f(6, 9, 4, 1), middle: f(58, 84, 44, 0), ring: f(58, 88, 48, -7), pinky: f(80, 80, 46, -8), cup: 0.5, wrist: 6 },
  pinch: { thumb: t(26, 50, 93, 32, 2), index: f(52, 42, 26, -5), middle: f(38, 40, 18, -2), ring: f(30, 34, 16, -6), pinky: f(24, 28, 13, -12), cup: 0.45, wrist: 14 },
  grip: { thumb: t(38, 52, 74, 38, 44), index: f(62, 74, 38, 1), middle: f(66, 78, 42, 1), ring: f(64, 80, 44, -4), pinky: f(80, 78, 44, -5), cup: 0.65, wrist: 14 },
  cup: { thumb: t(30, 30, 50, 14, 16), index: f(32, 26, 14, -1), middle: f(34, 28, 15, 0), ring: f(38, 30, 16, 1), pinky: f(42, 32, 17, 3), cup: 1, wrist: 8 },
  plunge: { thumb: t(20, 20, 40, 10, 8), index: f(9, 8, 4, 0), middle: f(11, 10, 4, 0), ring: f(12, 10, 5, 0), pinky: f(13, 9, 5, 1), cup: 0.35, wrist: -2 },
  wave: { thumb: t(50, 10, 26, 2, 0), index: f(-1, 6, 3, 9), middle: f(1, 8, 4, 0), ring: f(4, 11, 6, -8), pinky: f(5, 14, 7, -19), cup: 0.05, wrist: 14 },
  holdMatch: { thumb: t(24, 43, 80, 12, 25), index: f(48, 44, 35, -5), middle: f(50, 60, 34, -1), ring: f(58, 70, 38, -3), pinky: f(72, 66, 38, -6), cup: 0.5, wrist: 12 },
  holdPen: { thumb: t(25, 43, 74, 15, 32), index: f(48, 49, 19, -4), middle: f(55, 46, 20, 0), ring: f(60, 70, 38, -3), pinky: f(74, 68, 38, -6), cup: 0.55, wrist: 22 },
  holdHandle: { thumb: t(22, 49, 57, 22, 24), index: f(66, 82, 44, 1), middle: f(70, 86, 46, 0), ring: f(64, 86, 46, -7), pinky: f(82, 82, 46, -9), cup: 0.7, wrist: 16 },
}

/** Fill the gaps of a partial pose from a base pose. */
export function complete(p: HandPose, base: Full = POSES.rest): Full {
  return {
    thumb: { ...base.thumb, ...p.thumb }, index: { ...base.index, ...p.index }, middle: { ...base.middle, ...p.middle },
    ring: { ...base.ring, ...p.ring }, pinky: { ...base.pinky, ...p.pinky },
    cup: p.cup ?? base.cup, wrist: p.wrist ?? base.wrist,
  }
}

/** Flat layout used by the springs: thumb 5, then 4 per finger, then cup and wrist. */
export const DOF = 23
export const slot = { thumb: 0, index: 5, middle: 9, ring: 13, pinky: 17, cup: 21, wrist: 22 } as const

export function flatten(p: Full, out = new Float32Array(DOF)) {
  const th = p.thumb
  out[0] = th.out; out[1] = th.drop; out[2] = th.roll; out[3] = th.mcp; out[4] = th.ip
  for (const n of ['index', 'middle', 'ring', 'pinky'] as const) {
    const s = slot[n], q = p[n]
    out[s] = q.mcp; out[s + 1] = q.pip; out[s + 2] = q.dip; out[s + 3] = q.spread
  }
  out[21] = p.cup; out[22] = p.wrist
  return out
}
