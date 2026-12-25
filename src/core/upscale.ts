/**
 * three's temporal upscaler with a few changes, above all: every pixel remembers how many frames it has averaged.
 *
 * The original gives each new frame a fortieth of the picture whatever happened before. A spot that something just
 * moved away from starts from one blurry frame and then needs a second or two to get sharp, and thin lines on it come
 * back dotted. Here such a spot counts from zero again: the second frame weighs half, the third a third, until it
 * reaches the original's fortieth. What has been in view for a while looks exactly as before.
 *
 * Old colours are also let go once nothing like them is left around a pixel, so flames, sparks and dust, which cannot
 * say that they moved, leave no combs.
 *
 * The count travels in the picture's alpha, so read only the colour of what comes out.
 */
import { NodeMaterial } from 'three/webgpu'
import * as TSL from 'three/tsl'
import TAAUNode from 'three/addons/tsl/display/TAAUNode.js'
import { clipAABB, flickerReduction, sampleCurrentDepth } from 'three/addons/tsl/utils/TAAUtils.js'

const { Fn, OnAfterRenderPipeline, OnBeforeRenderPipeline, context, convertToTexture, float, ivec2, luminance, max, mix, safeHalfFloat, uv, vec2, vec4 } = TSL as any
const Base = TAAUNode as any
const around = [[0, 0], [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]

class Upscaler extends Base {
  static get type() { return 'Upscaler' }

  // Follows TAAUNode.setup (three 0.188) line by line except where a comment says otherwise.
  setup(builder: any) {
    const me = this as any
    me.depthNode.build(builder)
    me.velocityNode.build(builder)
    me.beautyNode.build(builder)
    if (builder.renderPipeline && !builder.context.renderPipelineState.viewOffsetOwner) {
      builder.context.renderPipelineState.viewOffsetOwner = me
      OnBeforeRenderPipeline(() => {
        const t = (me.beautyNode.isRTTNode ? me.beautyNode.renderTarget : me.beautyNode.passNode.renderTarget).texture
        me.setViewOffset(t.width, t.height)
      })
      OnAfterRenderPipeline(() => me.clearViewOffset())
    }
    const historyNode = me._historyTextureNode
    const resolve = Fn(() => {
      const uvNode = uv()
      const inputSize = me.beautyNode.size()
      const inputSizeF = vec2(inputSize)
      const pIn = uvNode.mul(inputSizeF)
      const closestTapF = pIn.sub(vec2(0.5).add(me._jitterOffset)).round()
      const closestTap = ivec2(closestTapF)
      const now = sampleCurrentDepth(me.depthNode, closestTapF, me._cameraNearFar)
      const closestDepth = now.get('closestDepth')
      const farthestDepth = now.get('farthestDepth')
      const historyUV = me._reprojection.getHistoryUV(uvNode, now.get('closestPositionTexel')).toConst()
      const previousDepth = me._reprojection.getPreviousDepth(historyUV, me._cameraNearFar)
      const isValidUV = historyUV.greaterThanEqual(0).all().and(historyUV.lessThanEqual(1).all())
      const isEdge = farthestDepth.sub(closestDepth).greaterThan(me.edgeDepthDiff)
      const isDisocclusion = closestDepth.sub(previousDepth).greaterThan(me.depthThreshold)
      // Changed: a spot beside something that moves past it borrows that thing's movement, and with it its colour. The
      // count of such a spot is stored negative, and once the thing has gone it starts over. Otherwise an arm that
      // sweeps by leaves its outline behind like threads.
      const past = historyNode.sample(historyUV).toConst()
      const wasBeside = past.a.lessThan(0).and(isEdge.not())
      const isBeside = isEdge.and(me._reprojection.getHistoryUV(uvNode, closestTapF).sub(historyUV).mul(inputSizeF).length().greaterThan(0.25))
      const hasValidHistory = isValidUV.and(isEdge.or(isDisocclusion.not())).and(wasBeside.not())
      let centerColor: any, sampleMin: any, sampleMax: any
      const sumColor = vec4(0).toVar()
      const sumWeight = float(0).toVar()
      const moment1 = vec4(0).toVar()
      const moment2 = vec4(0).toVar()
      const kernelScale = hasValidHistory.select(vec2(historyNode.size()).div(inputSizeF).min(1.99), vec2(1)).toConst()
      for (const [x, y] of around) {
        const tap = closestTap.add(ivec2(x, y))
        const delta = pIn.sub(vec2(tap).add(vec2(0.5).add(me._jitterOffset))).mul(kernelScale)
        const d2 = delta.dot(delta)
        const taper = d2.mul(0.25).oneMinus().max(0)
        const w = d2.oneMinus().mul(taper.pow2()).mul(taper)
        const c = safeHalfFloat(me.beautyNode.load(tap.clamp(ivec2(0), ivec2(inputSize).sub(1))))
        if (!centerColor) centerColor = sampleMin = sampleMax = c
        else { sampleMin = sampleMin.min(c); sampleMax = sampleMax.max(c) }
        sumColor.addAssign(c.mul(w))
        sumWeight.addAssign(w)
        moment1.addAssign(c)
        moment2.addAssign(c.pow2())
      }
      const hasCoverage = sumWeight.greaterThan(1e-5)
      const filtered = sumColor.div(sumWeight.max(1e-5)).clamp(sampleMin, sampleMax)
      const currentColor = hasCoverage.select(filtered, centerColor)
      const mean = moment1.div(9)
      const motionFactor = uvNode.sub(historyUV).mul(inputSizeF).length().div(me.maxVelocityLength).saturate()
      const varianceGamma = mix(0.5, 1, motionFactor.oneMinus().pow2())
      const variance = moment2.div(9).sub(mean.pow2()).max(0).sqrt().mul(varianceGamma)
      const minColor = mean.sub(variance)
      const maxColor = mean.add(variance)
      // The history's alpha is the count, so it stays out of everything that treats it as a colour.
      const historyColor = vec4(safeHalfFloat(vec4(past.rgb, 1)).rgb, 1).toConst()
      const clippedHistoryColor = clipAABB(mean.clamp(minColor, maxColor), historyColor, minColor, maxColor)
      const meanLuma = luminance(mean.rgb).toConst()
      const thinFeature = luminance(currentColor.rgb).sub(meanLuma).abs().div(meanLuma).smoothstep(0, 0.2)
      const isDepthChanged = closestDepth.sub(previousDepth).abs().greaterThan(me.depthThreshold)
      // A flame is so much brighter than what it leaves that one look is enough: start over.
      const gone = historyColor.rgb.greaterThan(sampleMax.rgb.mul(2).add(0.5)).any()
      const count = gone.select(0, past.a.abs().min(1 / me.currentFrameWeight)).toConst()
      // Changed: old colours are only held on to while something like them is still here. A flame or a speck of dust that
      // has moved on tells nobody that it moved, and used to leave a comb of itself behind. The small fixed allowance has
      // to stay tiny: at 0.05 a passing lamp left bright grains on the ceiling of a dark car.
      const still = historyColor.rgb.lessThanEqual(sampleMax.rgb.mul(1.5).add(0.002)).all().and(historyColor.rgb.greaterThanEqual(sampleMin.rgb.div(1.5).sub(0.002)).all())
      const lock = isValidUV.and(isDepthChanged.not()).and(still).select(thinFeature, float(0))
      const lockedHistoryColor = mix(clippedHistoryColor, historyColor, lock)
      const sampleWeight = hasCoverage.select(sumWeight.mul(kernelScale.x.mul(kernelScale.y)), 0).toConst()

      // Changed from here: a running average that settles at the original weight. A first frame counts for one and a
      // half, because edges that come and go with the jitter would flicker if it counted for less.
      const share = sampleWeight.div(count.add(sampleWeight).max(1e-4)).max(sampleWeight.mul(me.currentFrameWeight))
      const currentWeight = hasValidHistory.select(share.add(motionFactor).saturate(), 1)
      const seen = hasValidHistory.select(count.add(sampleWeight), 1.5).mul(isBeside.select(-1, 1))
      return vec4(flickerReduction(vec4(currentColor.rgb, 1), lockedHistoryColor, currentWeight).rgb, seen)
    })
    const shared = context(builder.getSharedContext())
    ;(me._resolveMaterial as NodeMaterial).contextNode = shared
    me._resolveMaterial.fragmentNode = resolve()
    me._seedMaterial.contextNode = shared
    me._seedMaterial.fragmentNode = me.beautyNode.sample(uv())
    return me._textureNode
  }
}
export const upscale = (beauty: any, depth: any, velocity: any, camera: any) => new (Upscaler as any)(convertToTexture(beauty), depth, velocity, camera)
