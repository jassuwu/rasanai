import * as THREE from 'three/webgpu'
import { merge, mesh, panel, put, slab, tube } from './geo'
import { atan, float, glaze, grain, hash1, metal, mix, normalize, paint, positionWorld, pow, smoothstep, texture, tiles, uniform, uv, vec2, vec3, cameraPosition, type N } from './mats'
import { DADO, DOOR, ROOM, TILE, WINDOW } from './plan'

const { x0, x1, z0, z1, h } = ROOM

export interface Shell { root: THREE.Group; floor: THREE.Mesh; wet: { value: number } }

/** Walls, floor, ceiling, frame, window. `floorView` is the room seen in the floor. */
export function shell(floorView: THREE.Texture, u: { bulb: any; street: any; glow: any; seep: any; feet: any }): Shell {
  const root = new THREE.Group()
  const wet = uniform(1)

  const wallTile = tiles({
    groutColor: '#b3a391', dirt: 0.5,
    finish: ({ p, id, color: c, rough }) => {
      // old glaze crazes, and the bottom rows have seen a mop
      const low: N = smoothstep(0.35, 0.0, p.y).mul(grain(p, 0.7).g.mul(0.8).add(0.2))
      const odd: N = smoothstep(0.965, 0.975, hash1(id.add(3.7)))
      const c2: N = mix(c, c.mul(vec3(0.93, 0.97, 0.99)), odd)
      return { color: mix(c2, c2.mul(vec3(0.72, 0.62, 0.5)), low.mul(0.55)), rough: rough.add(low.mul(0.2)) }
    },
  })
  const wallPaint = paint({ color: '#c7b591', rough: 0.72, bump: 0.09, dirt: 0.8 })
  const pink = { row: TILE, rough: 0.13, vary: 0.05, tilt: 0.011 }, green = { row: 0.05, rough: 0.1, vary: 0.12, tilt: 0.02 }

  const wall = (parts: [number, number, number, number][], at: [number, number, number], ry: number) => {
    const g = new THREE.Group()
    for (const [a, b, c, d] of parts) {
      if (c < DADO) g.add(mesh(glaze(panel(a, b, c, Math.min(d, DADO)), '#d8b3a2', pink), wallTile, { cast: false }))
      if (d > DADO) {
        g.add(mesh(panel(a, b, Math.max(c, DADO), d), wallPaint, { cast: false }))
        if (c <= DADO) {
          // a rounded black strip caps the tiles
          const strip = panel(a, b, 0, 0.05, 1, 6)
          const p = strip.attributes.position
          for (let i = 0; i < p.count; i++) { const k = p.getY(i) / 0.05; p.setZ(i, 0.014 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(k * 2 - 1), 3)))) }
          strip.computeVertexNormals()
          // far from the floor, whatever its own ruler says: no mop reaches it
          const q = strip.attributes.uv; for (let i = 0; i < q.count; i++) q.setY(i, q.getY(i) + 1)
          const s = mesh(glaze(strip, '#1f2b27', green), wallTile); s.position.y = DADO - 0.004; g.add(s)
        }
      }
    }
    g.position.set(...at)
    g.rotation.y = ry
    root.add(g)
    return g
  }
  const jamb = 0.012
  wall([[x0, DOOR.x0 - jamb, 0, h], [DOOR.x1 + jamb, x1, 0, h], [DOOR.x0 - jamb, DOOR.x1 + jamb, DOOR.h + jamb, h]], [0, 0, z0], 0)
  const wa = -(WINDOW.z + WINDOW.w / 2), wb = -(WINDOW.z - WINDOW.w / 2), wc = WINDOW.y - WINDOW.h / 2, wd = WINDOW.y + WINDOW.h / 2
  wall([[-z1, wa, 0, h], [wb, -z0, 0, h], [wa, wb, 0, wc], [wa, wb, wd, h]], [x0, 0, 0], Math.PI / 2)
  wall([[z0, z1, 0, h]], [x1, 0, 0], -Math.PI / 2)
  wall([[-x1, -x0, 0, h]], [0, 0, z1], Math.PI)

  const lid = mesh(panel(x0, x1, z0, z1), paint({ color: '#cfc3a8', rough: 0.85, bump: 0.12, dirt: 0.6 }), { cast: false })
  lid.rotation.x = Math.PI / 2
  lid.position.y = h
  root.add(lid)

  // --- floor: black and white, laid straight, worn where people stand, wet where people wash
  const floorMat = tiles({
    size: [0.1, 0.1], color: '#cfc5b0', other: '#23211f', groutColor: '#6b6154', rough: 0.3, tilt: 0.009, vary: 0.09, grout: 0.0032, dirt: 0.7, offset: [0.02, 0.03],
    finish: ({ p, tile, color: c, rough, normal }) => {
      const w: N = positionWorld.xz
      const blot: N = grain(w, 2.7).r.mul(0.86).add(grain(w, 1.1).r.mul(0.14))
      const near = (x: number, z: number, r: number): N => smoothstep(r, r * 0.25, w.sub(vec2(x, z)).length())
      const where: N = near(-0.42, -0.62, 0.62).mul(0.34).add(near(0.1, 0.34, 0.75).mul(0.27)).add(near(0.45, -0.75, 0.4).mul(0.12))
      const pool: N = smoothstep(0.62, 0.71, blot.add(where).sub(float(1).sub(wet).mul(0.4))).mul(mix(0.75, 1, tile))
      const sheen: N = smoothstep(0.45, 0.68, blot.add(where))
      // water levels the tile edges and hides the grain
      const meniscus: N = pool.mul(float(1).sub(pool)).mul(4)
      const n2: N = normalize(mix(normal, vec3(grain(w.add(0.2), 0.8).g.sub(0.5).mul(0.02), grain(w.add(0.6), 0.8).g.sub(0.5).mul(0.02), 1), pool.mul(0.92)).add(vec3(meniscus.mul(0.02), 0, 0)))
      const r: N = mix(mix(rough.add(grain(w, 0.4).g.sub(0.4).mul(0.3)), float(0.16), sheen.mul(0.55)), float(0.05), pool)
      const c2: N = c.mul(mix(1, 0.62, pool)).mul(mix(0.86, 1.04, grain(w, 1.3).r))
      // the room, upside down
      const at: N = vec2(w.x.sub(x0).div(x1 - x0), float(1).sub(w.y.sub(z0).div(z1 - z0))).add(n2.xy.mul(vec2(0.16, 0.16)))
      const view: N = normalize(cameraPosition.sub(positionWorld))
      const f: N = float(0.035).add(pow(float(1).sub(view.y.max(0.02)), 5).mul(0.9)).mul(mix(0.32, 1, pool.max(sheen.mul(0.45)))).mul(mix(0.35, 1, tile.max(pool)))
      const glass: N = texture(floorView, at).level(mix(3.6, 0.7, pool).sub(sheen.mul(1.2)).max(0)).rgb
      // the party under the door: a bright slot seen from the floor, less whatever part of it has feet in it
      const away: N = w.y.sub(z0).max(0.004), arc = (a: N, b: N): N => atan(b.sub(w.x).div(away)).sub(atan(a.sub(w.x).div(away)))
      const foot = (c: N, half: number): N => arc(c.sub(half).clamp(DOOR.x0, DOOR.x1), c.add(half).clamp(DOOR.x0, DOOR.x1))
      const slot: N = arc(float(DOOR.x0), float(DOOR.x1)).sub(foot(u.feet.x, 0.055)).sub(foot(u.feet.y, 0.05)).sub(foot(u.feet.z, 0.06)).sub(foot(u.feet.w, 0.05)).max(0)
      // and the lamps far behind them, which draw each foot out across the tiles
      const far: N = mix(w.x, float(0.95), away.add(0.12).div(away.add(4.2))), soft: N = away.mul(0.05).add(0.012)
      const band = (a: N, b: N): N => smoothstep(a.sub(soft), a.add(soft), far).mul(smoothstep(b.add(soft), b.sub(soft), far))
      const legs: N = [[u.feet.x, 0.055], [u.feet.y, 0.05], [u.feet.z, 0.052], [u.feet.w, 0.05]].reduce((k: N, [c, half]: any) => k.mul(float(1).sub(band(c.sub(half), c.add(half)))), float(1))
      const streak: N = band(float(DOOR.x0), float(DOOR.x1)).mul(legs).mul(pow(float(0.16).div(away.add(0.16)), 1.25))
      const spill: N = u.glow.mul(u.seep).mul(slot.mul(0.32).mul(pow(float(0.05).div(away.add(0.05)), 0.9)).add(streak.mul(1.5)))
      return { color: c2, rough: r, normal: n2, emissive: glass.mul(f).add(c2.add(0.012).mul(spill).mul(mix(1, 0.4, pool))) }
    },
  })
  const floor = mesh(panel(x0, x1, -z1, -z0), floorMat, { cast: false, name: 'floor' })
  floor.rotation.x = -Math.PI / 2
  root.add(floor)

  // --- door frame
  const gloss = paint({ color: '#c9bb9b', rough: 0.34, bump: 0.05, dirt: 0.5, streak: true })
  const fw = 0.072
  const rail = (w: number, hh: number, x: number, y: number) => {
    const g = merge(slab(w, hh, 0.02, 0.006), put(slab(Math.max(0.018, w - 0.03), Math.max(0.018, hh - 0.03), 0.012, 0.005), 0, 0, 0.013))
    const m = mesh(g, gloss); m.position.set(x, y, z0 + 0.008); root.add(m)
  }
  rail(fw, DOOR.h + fw, DOOR.x0 - fw / 2 - 0.004, (DOOR.h + fw) / 2)
  rail(fw, DOOR.h + fw, DOOR.x1 + fw / 2 + 0.004, (DOOR.h + fw) / 2)
  rail(DOOR.x1 - DOOR.x0 + fw * 2 + 0.008, fw, (DOOR.x0 + DOOR.x1) / 2, DOOR.h + fw / 2 + 0.004)
  // lining and stop behind it
  const lining = merge(
    put(slab(0.02, DOOR.h + 0.02, DOOR.wall, 0.003), DOOR.x0 - 0.011, DOOR.h / 2, -DOOR.wall / 2),
    put(slab(0.02, DOOR.h + 0.02, DOOR.wall, 0.003), DOOR.x1 + 0.011, DOOR.h / 2, -DOOR.wall / 2),
    put(slab(DOOR.x1 - DOOR.x0 + 0.04, 0.02, DOOR.wall, 0.003), (DOOR.x0 + DOOR.x1) / 2, DOOR.h + 0.011, -DOOR.wall / 2),
    put(slab(0.014, DOOR.h, 0.03, 0.003), DOOR.x0 + 0.004, DOOR.h / 2, -DOOR.t - 0.022),
    put(slab(0.014, DOOR.h, 0.03, 0.003), DOOR.x1 - 0.004, DOOR.h / 2, -DOOR.t - 0.022),
    put(slab(DOOR.x1 - DOOR.x0, 0.014, 0.03, 0.003), (DOOR.x0 + DOOR.x1) / 2, DOOR.h - 0.004, -DOOR.t - 0.022),
  )
  const lin = mesh(lining, gloss); lin.position.z = z0; root.add(lin)
  const sill = mesh(slab(DOOR.x1 - DOOR.x0 + 0.02, 0.008, DOOR.wall + 0.01, 0.003), metal('#a8873f', 0.34, { tarnish: 0.6 })); sill.position.set((DOOR.x0 + DOOR.x1) / 2, 0.001, z0 - DOOR.wall / 2); root.add(sill)

  // --- a small frosted window with a street behind it
  const win = new THREE.Group()
  win.position.set(x0, WINDOW.y, WINDOW.z)
  win.rotation.y = Math.PI / 2
  const frame = paint({ color: '#c6baa0', rough: 0.45, bump: 0.07, dirt: 0.7 })
  const W = WINDOW.w, H = WINDOW.h, deep = 0.09
  win.add(mesh(merge(
    put(slab(W, 0.02, deep, 0.003), 0, H / 2 - 0.01, -deep / 2), put(slab(W, 0.02, deep, 0.003), 0, -H / 2 + 0.01, -deep / 2),
    put(slab(0.02, H, deep, 0.003), -W / 2 + 0.01, 0, -deep / 2), put(slab(0.02, H, deep, 0.003), W / 2 - 0.01, 0, -deep / 2),
    put(slab(W, 0.034, 0.03, 0.005), 0, H / 2 - 0.03, -deep + 0.015), put(slab(W, 0.034, 0.03, 0.005), 0, -H / 2 + 0.03, -deep + 0.015),
    put(slab(0.034, H, 0.03, 0.005), -W / 2 + 0.03, 0, -deep + 0.015), put(slab(0.034, H, 0.03, 0.005), W / 2 - 0.03, 0, -deep + 0.015),
    put(slab(0.022, H, 0.026, 0.004), 0, 0, -deep + 0.015),
    put(slab(W + 0.06, 0.022, 0.13, 0.005), 0, -H / 2 - 0.004, 0.02),
  ), frame))
  const frost = new THREE.MeshBasicNodeMaterial()
  const q: N = uv()
  const pebble: N = grain(q, 0.13)
  const lampAt: N = smoothstep(0.24, 0, q.add(vec2(pebble.r.sub(0.5), pebble.g.sub(0.5)).mul(0.07)).sub(vec2(0.05, -0.03)).length())
  const sky: N = mix(vec3(0.012, 0.02, 0.045), vec3(0.03, 0.04, 0.075), smoothstep(-0.25, 0.25, q.y))
  frost.colorNode = sky.add(vec3(1.0, 0.5, 0.17).mul(pow(lampAt, 2.2)).mul(0.5)).mul(mix(0.7, 1.2, pebble.g)).mul(u.street)
  const pane = mesh(panel(-W / 2, W / 2, -H / 2, H / 2), frost, { cast: false }); pane.position.z = -deep + 0.012
  win.add(pane)
  root.add(win)

  // --- painted pipe in the corner, and the boxing nobody finished
  const pipe = mesh(merge(tube([new THREE.Vector3(-1.075, 0, -1.29), new THREE.Vector3(-1.075, 1.2, -1.292), new THREE.Vector3(-1.075, h, -1.29)], 0.017, 6, 12), put(slab(0.05, 0.02, 0.05, 0.004), -1.09, 0.7, -1.31), put(slab(0.05, 0.02, 0.05, 0.004), -1.09, 1.95, -1.31)), paint({ color: '#bfae8d', rough: 0.4, dirt: 0.8 }))
  root.add(pipe)
  return { root, floor, wet }
}
