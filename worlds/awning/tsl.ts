// The shading language is a joy to write and a misery to type. One door, no types.
import * as T from 'three/tsl'

const t = T as unknown as Record<string, any>
export const {
  abs, acos, add, asin, atan, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, convertToTexture, cos, cross, dot, exp, float,
  floor, Fn, fract, hash, instanceIndex, int, ivec2, length, Loop, materialAO, materialColor, materialRoughness, max, min, mix, mod, mrt, mx_noise_float, normalize,
  normalMap, normalView, normalWorld, normalWorldGeometry, output, pass, positionGeometry, positionLocal, positionWorld, pow, reflect, refract, rtt, screenCoordinate, screenUV, select, sign, sin, smoothstep, sqrt, step,
  tan, texture, textureLoad, transformNormalToView, uint, uniform, uniformArray, uv, varying, vec2, vec3, vec4, vertexIndex, viewportSize, Discard, faceDirection, normalLocal, cameraNear, tangentLocal, perspectiveDepthToViewZ,
} = t
