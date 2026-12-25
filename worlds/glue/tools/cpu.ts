// What the start costs in processor seconds, piece by piece. Wall time says nothing on a busy machine.
import './stub'
import * as THREE from 'three/webgpu'
const cpu = () => process.cpuUsage().user / 1e3
let was = cpu()
const mark = (n: string) => { const t = cpu(); console.log(n.padEnd(14), (t - was).toFixed(0), 'ms'); was = cpu() }
const { hand } = await import('@core/hand'), { makePalm } = await import('../palm'), { makeGive } = await import('../give'), { makeWet } = await import('../wet')
const { firstPour } = await import('../pour'), { cutSheet } = await import('../sheet'), { makeFilm, GAMMA } = await import('../film'), { filmMesh } = await import('../filmMesh'), { setHand } = await import('../views'), { random } = await import('@core/feel')
mark('modules')
const left = await hand({ side: 'left', skin: 'brown', sleeve: 'school' }); mark('hand')
await hand({ side: 'right', skin: 'brown', sleeve: 'school' }); mark('hand 2')
setHand(left)
const palm = makePalm(left); mark('palm')
const give = makeGive(); palm.update(); mark('palm.update'); palm.settle(); mark('palm.settle'); palm.land(); mark('palm.land')
const allowed = (x: number, z: number) => palm.facing(x, z) > 0.42
const wet = makeWet(palm, new THREE.Texture(), give, (x, z) => palm.facing(x, z) > 0.36); mark('wet')
const pour = firstPour(palm.marks, allowed); mark('first pour')
const g = wet.trim(pour); mark('trim')
const sheet = cutSheet(g, () => true, random(4)); mark('cut sheet')
const film = makeFilm(sheet, new Float32Array(sheet.n).fill(GAMMA)); mark('film')
const at = palm.attach(sheet.uv); mark('attach')
film.lay(palm.follow(at, give), () => 0); mark('lay')
filmMesh(film, new THREE.Texture()); mark('mesh')
for (let i = 0; i < 60; i++) film.step(1 / 60, palm.follow(at, give)); mark('60 steps')
process.exit(0)
