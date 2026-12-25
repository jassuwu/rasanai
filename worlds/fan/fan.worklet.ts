import { Engine } from './dsp.ts'

declare const sampleRate: number
declare const currentTime: number
declare class AudioWorkletProcessor { port: MessagePort }
declare function registerProcessor(name: string, c: unknown): void

/** Messages in: `{ mouth }`, `{ key }`, `{ knob }`, `{ sing, height, vowel }`, `{ flap }`, `{ touch }`, `{ poke }`, `{ held }`. Out: a Report, a few hundred times a second. */
class FanProcessor extends AudioWorkletProcessor {
  engine = new Engine(sampleRate)
  blocks = 0
  outs: Float32Array[] = new Array(6)
  constructor() {
    super()
    const e = this.engine
    this.port.onmessage = ({ data: d }) => {
      if (d.mouth) { e.mouth.x = d.mouth.x; e.mouth.y = d.mouth.y; e.mouth.z = d.mouth.z }
      if (d.key !== undefined) e.press(d.key)
      if (d.knob !== undefined) e.knob(d.knob)
      if (d.sing !== undefined) e.singer.on = d.sing
      if (d.height !== undefined) { e.singer.height = d.height; e.singer.vowel = d.vowel }
      if (d.flap !== undefined) e.air.flap = d.flap
      if (d.poke) e.air.poke(d.poke)
      if (d.held !== undefined) e.held = d.held
      if (d.touch !== undefined) e.air.touch(d.touch)
      if (d.set) { e.rotor.turn = d.set.turn; e.rotor.speed = d.set.speed; e.rotor.key = d.set.key }
    }
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    const o = this.outs
    o[0] = outputs[0][0]; o[1] = outputs[0][1]; o[2] = outputs[1][0]; o[3] = outputs[1][1]; o[4] = outputs[2][0]; o[5] = outputs[2][1]
    const r = this.engine.process(inputs[0]?.[0] ?? null, o, o[0].length, currentTime)
    if (++this.blocks % 2 === 0) this.port.postMessage(r)
    return true
  }
}
registerProcessor('fan', FanProcessor)
