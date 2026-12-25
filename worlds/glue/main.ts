import * as THREE from 'three/webgpu'
import { positionWorld } from 'three/tsl'
import { hand } from '@core/hand'
import { head } from '@core/camera'
import { pointer } from '@core/pointer'
import { stage } from '@core/stage'
import { title, type Title } from '@core/title'
import { makeBottle } from './bottle'
import { makeGive } from './give'
import { makePalm } from './palm'
import { play } from './play'
import { loadPrint } from './relief'
import { makeRoom } from './room'
import { dressPalm } from './skin'
import { makeSound } from './sound'
import { study } from './study'
import { makeStrings } from './strings'
import { makeVeil } from './veil'
import { setHand, views } from './views'
import { makeWet } from './wet'

const st = await stage({
  slug: 'glue', fov: views.palm.fov, near: 0.03, far: 12, dof: true, gi: { radius: 0.35, thickness: 0.03, intensity: 5 },
  look: { exposure: 1, focus: 0.29, focusRange: 0.12, bokeh: 1.6, warmth: 0.1, bloom: 0.16 },
})
const { scene } = st
const lab = import.meta.env.DEV ? study(st) : null, moving = lab?.st ?? st
const p = pointer(moving)
const h = head(moving, p, { eye: views.palm.eye.clone(), target: views.palm.look.clone(), yaw: 0.047, pitch: 0.031, lean: 0.014, sway: 0.5 })
const [print, left, right, room] = await Promise.all([loadPrint(), hand({ side: 'left', skin: 'brown', sleeve: 'school' }), hand({ side: 'right', skin: 'brown', sleeve: 'school' }), makeRoom(st)])

setHand(left)
scene.add(left.root, right.root)
const palm = makePalm(left), give = makeGive()
dressPalm(left, print, give)
palm.update(); palm.settle(); palm.land()

const wet = makeWet(palm, print, give, (x, z) => palm.facing(x, z) > 0.36)
const veil = makeVeil(st.renderer)
for (const m of [left.material, room.top, room.pages]) veil.under(m, positionWorld)
const strings = makeStrings(), bottle = makeBottle()
scene.add(wet.mesh, strings.mesh)
const sound = await makeSound()
let t: Title | null = null
const world = play({ st, p, h, t: () => t, left, right, palm, give, wet, print, bottle, strings, sound, views })

moving.tick((dt, time) => {
  left.update(dt)
  palm.update(); palm.land()
  world.step(dt, time)
  if (!lab?.blind) veil.render(world.layers)
}, 10)

t = title(st, { name: 'peeling dried glue off your palm', line: 'find an edge and pull, slowly', enter: 'hold out your hand' })
if (lab) {
  lab.drawn = () => veil.render(world.layers)
  ;(window as any).__test = { ahead: lab.ahead, freeze: lab.freeze, world, THREE, camera: st.camera, views, st, bottle, wet, sound, get film() { return world.film } }
}
// Everything that only turns up later is drawn once behind the title, so nothing stalls on a shader when it does.
world.rehearse(true)
await st.ready()
await t.begun
world.rehearse(false)
sound.begin()
