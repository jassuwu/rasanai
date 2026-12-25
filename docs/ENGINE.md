# The engine in one page

```ts
import * as THREE from 'three/webgpu'
import { stage } from '@core/stage'          // renderer, light transport, lens, film, clock
import { title } from '@core/title'          // opening card, captions, sound button, way back
import { pointer } from '@core/pointer'      // one smoothed hand for mouse, pen and touch
import { head } from '@core/camera'          // a head on a neck: weight, breath, look-around
import { audio } from '@core/audio'          // buses, room reverb, samples, noise, friction grains
import { damp, spring, spring3, random, drift, story, smooth } from '@core/feel'
import { model, surface, hdri } from '@core/assets'

const st = await stage({ slug: 'velvet', fov: 38, dof: true, look: { exposure: 1.1 } })
const p = pointer(st)
const h = head(st, p, { eye: new THREE.Vector3(0, 1.1, 1.4), target: new THREE.Vector3(0, 0.6, 0) })
// ... build the scene ...
const t = title(st, { name: 'drawing on a velvet sofa', line: 'stroke it one way, then the other', enter: 'sit down' })
st.tick((dt, time) => { /* every frame */ })
await st.ready()        // compiles, warms up, then the title fades in over the living scene
await t.begun           // the click that lets sound start
```
`worlds/_core/main.ts` is a complete tiny example.

**Clock.** Use `dt`, `st.time` and `st.uTime` (shaders). Never `Date.now`, `performance.now`, `setTimeout` for anything
visible, or TSL's own `time`: headless shots run on simulated time. `story(st)` gives you `await s.wait(2)`,
`s.until(() => ...)`, `s.over(1.5, k => ...)` for scripted beats.

**Picture.** Order: pre-pass, screen-space GI (`gi`), rough reflections (`reflections`, off by default), beauty, temporal
upscale, `dof`, your `hdr` pass, bloom, AgX, grade, your `screen` pass, fade. Everything in `Look` animates with
`st.look({...}, seconds)`. Materials must be node materials. Rules that bite:
- GI and reflections skip materials with `transparent: true`. Prefer `alphaTest`, `alphaHash`, or opaque tricks.
- Anything you move with `positionNode` needs correct `castShadowPositionNode` too, and temporal upscaling wants motion
  vectors: deforming surfaces ghost if they move fast. Fast small particles are fine.
- Lights are physical: candela and lumens-ish values with decay 2. One shadow-casting key light at 2048, few others.
- `scene.environment` very low (0.02 to 0.2) as fill. An evenly lit scene is a dead scene.
- Compute: `renderer.compute(fn().compute(n))` in a tick.

**Cost.** Measured here at native resolution: base 7 ms, dof 2, gi 8, reflections 12+. Your frame should total about
16 ms on `bun tools/shot.ts <world> --gpu --size 1512x982 --dpr 2`; anything else on the GPU counts too, so compare with `_core`
run at the same moment. If you need reflections, consider giving up gi or dof, or use a planar mirror
(`reflector` in TSL) for one flat surface.

**Sound.** `audio.play(name, {gain, at, loop, fade, room, lowpass})`, `audio.pick(family)` for varied one-shots,
`audio.hiss()` for shaped noise, `audio.friction()` for rubbing driven by speed and pressure every frame,
`audio.room({seconds, damp, level})` for the space, `audio.muffle(bus, 0..1)` for doors. Names are in
`src/core/samples.gen.ts` and `docs/SOUNDS.md`. `audio.has(name)` tells you what
exists. Anything else you synthesise with `audio.ctx` into `audio.buses.foley.input`. Synthesis must be careful:
layered, filtered, randomised, never a bare oscillator beep.

**Looking.** `bun tools/shot.ts <world>` plays `worlds/<world>/shot.ts`:
```ts
import type { Shot } from '../../tools/shot'
export default async (s: Shot) => {
  await s.wait(1.5); await s.snap('title'); await s.begin(); await s.wait(1)
  await s.drag([0.3, 0.5], [0.7, 0.5], 1.2); await s.snap('stroke'); await s.burst('settle', 4, 1)
}
```
It prints paths, console errors, and a `sheet.jpg`. Pass another script path for close studies. `--audio` records the
sound and draws its spectrogram with loudness numbers, `--gpu` measures cost, `--phone` checks touch layout, `--size`
and `--dpr` for detail. Only five browsers run at once and the tool queues for you. Expose test hooks on
`window.__test` when a state is slow to reach, and drive them with `s.eval`.
