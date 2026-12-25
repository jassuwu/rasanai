import * as tsl from 'three/tsl'

// Node graphs are checked by the shader compiler; the published types reject half of what it accepts.
export const {
  Fn, If, Loop, abs, attribute, cameraPosition, cameraViewMatrix, clamp, color, cos, cross, diffuseColor, dot, exp, float, floor, fog, fract, hash, instanceIndex, instancedArray, int, lights, materialColor, interleavedGradientNoise, max, mix, mx_noise_float, normalMap, normalView, normalViewGeometry, normalWorld, normalize, perspectiveDepthToViewZ, positionGeometry, positionLocal, positionPrevious, positionViewDirection, positionWorld, pow, reflect, rtt, screenCoordinate, screenSize, screenUV, shadow, sin, smoothstep, storage, texture, uniform, uv, varying, vec2, vec3, vec4,
} = tsl as any
