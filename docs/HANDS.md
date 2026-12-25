# Hands

`@core/hand` is a first-person hand: rigged, skinned, sprung, and good down to about 7 cm from the camera.
Every pose and the close-ups are in `docs/hands-sheet.jpg`.

```ts
import { hand } from '@core/hand'

const h = await hand({ side: 'right', skin: 'brown', sleeve: 'school' })
scene.add(h.root)
h.elbow = new THREE.Vector3(0.22, 0.05, 0.45)     // world; the forearm always points home to here
h.pose('point')

// per frame
h.reach(hit.point, hit.normal)                     // index pad lands on the surface, wrist follows with weight
h.update(dt)
```

Options: `side` left or right, `skin` porcelain, fair, olive, brown (default) or deep, `sleeve` none, school, shirt or
sweater, `sleeveColor`, and a starting `pose`. `await` it during loading: about 4 MB of maps, shared by both hands.

## Light

It takes any three light. Give the key light a shadow: the shader reads that shadow map to measure how much flesh the
light has to cross, which is where red finger edges and soft shadow borders come from. Keep the shadow camera tight
round the hand, 0.3 mm per texel or finer looks best. Point lights and lights without shadows fall back to the
thickness of the resting hand. Raking light from one side with a low environment (0.1 to 0.3) flatters it most; a bright even
environment makes any skin look like plastic.

## Frame

Root origin is the wrist. Fingers run along -Z, the palm faces -Y, metres. A right hand has its thumb toward -X.
`joint(name)` takes WebXR names (`'index-finger-tip'`, `'wrist'`, `'thumb-phalanx-distal'` ...). In every joint -Z
runs toward the fingertip and +Y faces the nail side, so parenting a prop to a joint is predictable:

```ts
h.joint('index-finger-tip').add(thimble)
```

For something held, use `h.held` instead. It sits between the thumb and index pads with -Z running out past the
fingertips, leans back into the web of the thumb in `holdPen`, and lies through the fist in `holdHandle` and `grip` with -Z out on
the thumb side. Sizes the poses were fitted to: match 1 mm radius, pen 4 mm, handle 11 mm.

```ts
h.pose('holdMatch'); h.held.add(match)             // model the match along -Z, held near its tail
```

## Who moves the root

- Nothing called: `root` is yours. Set its position and rotation, call `update(dt)`, and the fingers still trail and breathe.
- `reach(target, normal?, o?)` every frame: the hand moves itself so that `o.tip` (`'index'` by default, any finger, or
  `'palm'`) touches `target`. Options: `lag` seconds behind the target (0.07), `press` metres into the surface
  (negative hovers), `pitch` extra degrees, `forward` to fix the heading.
- `place(position, quaternion?, lag?)`: the same springs, driving the wrist.
- `release()` gives the root back. `snap()` drops all lag, use it once when you first show the hand.

`target`, `normal` and `elbow` are in world space, and `root` may sit under any unscaled parent (the camera too).

## Pose

`pose(name | { index: { mcp, pip, dip, spread }, thumb: { out, drop, roll, mcp, ip }, cup, wrist }, seconds = 0.45)`

Angles are degrees from a dead straight flat hand; anything left out comes from `rest`. Names: `rest open flat spread
point pinch grip cup plunge wave holdMatch holdPen holdHandle`. `curl('ring', 0.6)` closes one finger over the pose;
`curl('ring', null)` hands it back.

## Skin

`h.skin` holds uniforms, all 0..1 unless noted: `wetness`, `dusting` (+ `dustColor`), `goosebumps`, `hair` (arm hair
lying to standing), `flush` (-1 cold .. 1 hot), `glow` (light bleeding through fingers, 0.5 by default; 1 looks lit from inside in warm sun). `dusting` 0.2 is a
haze, 0.6 leaves flour on every ridge with the palm lines showing through. The uniforms are per hand and can be animated.

```ts
h.skin.dusting.value = 0.7
```

## For simulations

```ts
for (const c of h.capsules()) collide(c.a, c.b, c.r)          // world space, buffers are reused every call

const p = h.palmPatch()                                        // welded palm + inner fingers, bind pose, uv, skinning
const film = p.geometry.attributes.position.array.slice()
p.follow(film, normals, 'world')                               // where that same skin is right now
```
`p.scale` is metres per uv unit, equal in u and v. `h.tip('index', out)` is a pad position, `h.tipVelocity` is the
velocity of the pad last used by `reach`.

## Good to know

- `h.life` scales tremor, breathing and finger trailing. Use 0 for stills.
- The tip trails a moving target by about 70 ms and does not overshoot. Lower `lag` for a nervous hand, raise it for a tired one.
- With a sleeve on, the arm narrows by 5 mm under the cloth so it cannot poke through.
- `dispose()` frees one hand; the maps stay cached for the next.
- Rebuilding: `bun tools/hand/build.ts` (mesh, rig, correctives), `bun tools/hand/bakein.ts` then `bun tools/hand/bake.ts` (maps),
  `bun tools/hand/pose.ts --solve pinch` (contacts), `bun tools/hand/motion.ts` (feel). The source sculpt is listed in `docs/credits/hands.md`.
