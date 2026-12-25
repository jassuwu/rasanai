// The main-thread end of the fan. Starts the worklet, hands it the microphone, and answers one question for the picture:
// where are the blades right now? When there is no sound clock (before the click, or in a headless shot) the same machine runs here instead.
import { audio } from '@core/audio'
import { fixedClock } from '@core/stage'
import { Rotor, SWING } from './rotor.ts'
import type { Mouth, Report } from './dsp.ts'
import worklet from './fan.worklet.ts?worker&url'

export type MicState = 'unasked' | 'on' | 'refused'

export interface Machine {
  turn: number; speed: number; yaw: number; yawSpeed: number; shake: number; mains: number; effort: number
  key: number; swinging: boolean
  voice: number; strobe: number; phase: number; solid: number; echo: number; caught: number; lungs: number; pressure: number
}

export async function sound() {
  const local = new Rotor()
  const m: Machine = { turn: local.turn, speed: 0, yaw: 0, yawSpeed: 0, shake: 0, mains: 1, effort: 0, key: 0, swinging: false, voice: 0, strobe: 100, phase: 0, solid: 0, echo: 0, caught: 0, lungs: 1, pressure: 0 }
  let node: AudioWorkletNode | null = null
  let last: Report | null = null
  let mic: MicState = 'unasked'
  let heard = 0
  let sing = false, height = 0.4, vowel = 0
  let fake = 0
  let flap = 0, held = 0

  const ready = audio.ctx.audioWorklet.addModule(worklet).then(() => {
    node = new AudioWorkletNode(audio.ctx, 'fan', { numberOfInputs: 1, numberOfOutputs: 3, outputChannelCount: [2, 2, 2], channelCount: 1, channelCountMode: 'explicit' })
    node.connect(audio.buses.world.input, 0)
    node.connect(audio.buses.voice.input, 1)
    node.connect(audio.wet, 2)
    // Anything pressed while this was still loading.
    if (local.key) node.port.postMessage({ set: { turn: local.turn, speed: local.speed, key: local.key } })
    node.port.onmessage = (e) => { last = e.data; heard = Math.max(heard, last!.mic) }
  }).catch((e) => console.warn('the fan will be silent: ' + e))

  const post = (d: unknown) => node?.port.postMessage(d)
  /** The sound clock only rules while it is really running. */
  const ruled = () => !fixedClock && !!node && !!last && audio.ctx.state === 'running'

  /** What is coming out of the speaker this instant. */
  function now() {
    const s = audio.ctx.getOutputTimestamp?.()
    if (s?.performanceTime && s.contextTime) return s.contextTime + (performance.now() - s.performanceTime) / 1000
    return audio.ctx.currentTime - (audio.ctx.outputLatency || 0.01)
  }

  const self = {
    m, ready, worklet,
    /** Called when a microphone that was working stops being there. */
    unplugged: () => {},
    get mic() { return mic },
    /** Loudest the microphone has been. Zero after a while means it is muted or covered. */
    get heard() { return heard },
    async listen() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, latency: 0 } as MediaTrackConstraints })
        await ready
        if (node) audio.ctx.createMediaStreamSource(stream).connect(node)
        stream.getTracks().forEach((k) => k.addEventListener('ended', () => { mic = 'refused'; self.unplugged() }))
        mic = 'on'
      } catch { mic = 'refused' }
      return mic
    },
    press(key: number) { m.key = key; local.key = key; post({ key }) },
    knob(out: boolean) { m.swinging = out; local.swinging = out; post({ knob: out }) },
    touch(v: number) { post({ touch: v }) },
    poke(what: string) { post({ poke: what }) },
    /** How far a long note has taken hold, 0..1. */
    held(v: number) { if (Math.abs(v - held) > 0.02 || (v < 0.01 && held > 0)) { held = v < 0.01 ? 0 : v; post({ held }) } },
    sing(on: boolean, h: number, v: number) {
      if (on !== sing) post({ sing: on })
      if (on) post({ height: h, vowel: v })
      sing = on; height = h; vowel = v
    },
    /** Test hook: pretend somebody is speaking this loudly at this pitch. */
    pretend(v: number, hz = 0) { fake = v; if (hz) m.strobe = hz },
    mouth(p: Mouth) { post({ mouth: p }) },
    flap(v: number) { if (Math.abs(v - flap) > 0.02) { flap = v; post({ flap: v }) } },
    step(dt: number) {
      if (ruled()) {
        const r = last!
        const ahead = Math.max(-0.1, Math.min(0.1, now() - r.at))
        // Reports carry the angle at a known time. Between them the blades just keep turning.
        const turn = r.turn + r.speed * ahead
        m.turn = turn
        m.speed = r.speed; m.yaw = r.yaw + r.yawSpeed * ahead; m.yawSpeed = r.yawSpeed; m.shake = r.shake; m.mains = r.mains; m.effort = r.effort
        m.voice = r.voice; m.strobe = r.strobe; m.phase = r.phase + r.strobe * ahead; m.solid = r.solid; m.echo = r.echo; m.caught = r.caught; m.lungs = r.lungs; m.pressure = r.pressure
        local.turn = m.turn; local.speed = m.speed; local.yaw = m.yaw; local.crank = Math.asin(Math.max(-1, Math.min(1, m.yaw / SWING))) / (Math.PI * 2); local.key = r.key; m.key = r.key; m.swinging = r.swinging
      } else {
        local.step(dt)
        local.read(m)
        const v = sing ? 0.8 : fake
        m.voice += (v - m.voice) * (1 - Math.exp(-dt * (v > m.voice ? 20 : 9)))
        m.solid = m.voice
        if (sing) m.strobe = 92 * Math.pow(3.6, height)
        m.phase += m.strobe * dt
      }
      void vowel
    },
  }
  return self
}
