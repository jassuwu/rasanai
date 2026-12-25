// The node language, untyped on purpose: its published types refuse half of what it can do.
import * as tsl from 'three/tsl'

const t = tsl as any
export const {
  Break, Fn, If, Loop, Return, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dot, exp, float, floor, fract, frontFacing, fwidth,
  instanceIndex, int, ivec2, length, log2, max, min, mix, normalWorld, normalWorldGeometry, normalize, positionGeometry, positionLocal, positionPrevious,
  positionWorld, positionWorldDirection, pow, reflect, screenCoordinate, screenUV, sin, smoothstep, step, storage, storageTexture, texture, textureStore,
  uniform, uv, varying, vec2, vec3, vec4, viewZToPerspectiveDepth, normalView, modelWorldMatrix, cross, instance, vertexIndex, mrt, rtt, billboarding, normalLocal,
} = t as Record<string, any>

/** What a thing looks like. The early pass only asks where things are and how they move, so there it costs nothing. */
export const looks = (f: () => any) => Fn((b: any) => (b.renderer.getMRT() ? vec4(0, 0, 0, 1) : f()))()
