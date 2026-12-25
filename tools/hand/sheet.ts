// bun tools/hand/sheet.ts poses|macro|join   docs/hands-sheet.jpg, in steps so a busy machine can keep up
import sharp from 'sharp'
const dir = new URL('../../.shots/hand/', import.meta.url).pathname, out = new URL('../../docs/hands-sheet.jpg', import.meta.url).pathname
const S = 'studio', W = 'window', side = { cam: [-0.27, 0.13, -0.1], look: [-0.01, -0.012, -0.07], fov: 32 }, over = { cam: [-0.17, 0.3, 0.1], look: [0, 0, -0.045], fov: 34 }, palm = { flip: 180, cam: [0, 0.38, 0.06], look: [0, 0, -0.055], fov: 34 }
const poses = [
  { pose: 'rest', light: S, ...over }, { pose: 'open', light: W, ...palm }, { pose: 'flat', light: S, ...over }, { pose: 'spread', light: S, ...palm },
  { pose: 'point', light: W, ...side, cam: [-0.27, 0.15, -0.13], look: [-0.01, 0, -0.1] }, { pose: 'pinch', light: S, ...side }, { pose: 'grip', light: W, flip: 150, cam: [-0.05, 0.34, -0.05], look: [0, 0, -0.03], fov: 32 }, { pose: 'cup', light: S, ...palm },
  { pose: 'plunge', light: W, ...side, cam: [-0.25, 0.2, 0], look: [0, 0, -0.09] }, { pose: 'wave', light: S, ...palm }, { pose: 'holdMatch', hold: 'match', light: W, ...side }, { pose: 'holdPen', hold: 'pen', light: S, ...side },
]
const macro = [
  { pose: 'open', flip: 180, light: 'raking', cam: [0.02, 0.13, -0.04], look: [0.012, 0, -0.06] }, { pose: 'open', light: 'raking', cam: [-0.01, 0.12, -0.065], look: [-0.008, 0.01, -0.082] },
  { pose: 'open', light: W, cam: [-0.03, 0.075, -0.155], look: [-0.018, 0, -0.163] }, { pose: 'spread', flip: 180, light: 'back', cam: [0.01, 0.16, -0.09], look: [0.008, 0, -0.128] },
  { pose: 'holdHandle', hold: 'rod', light: W, cam: [-0.24, 0.17, -0.12], look: [0, -0.01, -0.05], sleeve: 'school' }, { pose: 'rest', side: 'left', skin: 'deep', sleeve: 'sweater', light: 'raking', cam: [-0.1, 0.27, 0.1], look: [0, 0, -0.01] },
]
const step = process.argv[2]
if (step === 'join') {
  const w = 1920, a = await sharp(`${dir}sheet-poses.png`).resize(w).toBuffer({ resolveWithObject: true }), b = await sharp(`${dir}sheet-macro.png`).resize(w).toBuffer({ resolveWithObject: true })
  await sharp({ create: { width: w, height: a.info.height + b.info.height, channels: 3, background: '#000' } }).composite([{ input: a.data, left: 0, top: 0 }, { input: b.data, left: 0, top: a.info.height }]).jpeg({ quality: 88, mozjpeg: true }).toFile(out)
  console.log(out)
} else console.log(JSON.stringify(step === 'macro' ? macro : poses))
