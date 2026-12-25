import { Fn, interleavedGradientNoise, reference, renderGroup, screenCoordinate, texture, uniform, vec2, vogelDiskSample } from 'three/tsl'

/** Turns the pattern a little every frame, so that the eye adds the frames up to a soft edge instead of seeing grains. */
export const turnOver = uniform(0)
const TAPS = 7
export const softShadow: any = (Fn as any)(({ depthTexture, shadowCoord, shadow }: any) => {
  const size = (reference as any)('mapSize', 'vec2', shadow).setGroup(renderGroup), radius = (reference as any)('radius', 'float', shadow).setGroup(renderGroup)
  const r = radius.div(size), phi: any = (interleavedGradientNoise as any)(screenCoordinate.xy.add(vec2(turnOver.mul(5.588238)))).mul(Math.PI * 2)
  let sum: any = null
  for (let i = 0; i < TAPS; i++) { const s = (texture as any)(depthTexture, shadowCoord.xy.add((vogelDiskSample as any)(i, TAPS, phi).mul(r))).compare(shadowCoord.z); sum = sum ? sum.add(s) : s }
  return sum.div(TAPS)
})
