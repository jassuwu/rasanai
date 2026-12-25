/**
 * A body going down stairs in the dark. Two legs that push, a hip they carry, a head on a springy back.
 *
 * Nothing here knows about a "missing step". The legs run a motor program written from what the body believes the
 * next tread is: how far to lower, when the new foot will be there, when the old leg may let go. When the belief is
 * wrong the program still runs, and the fall or the jolt is whatever gravity makes of that.
 */
export interface Hold {
  x: number; y: number; z: number
  /** Direction of travel, radians, 0 looks down -z. */
  yaw: number
  /** What the body thinks the height here is, when that is not the truth. */
  belief?: number
  mat: string
  /** 0 firm .. 1 loose and talkative. */
  creak: number
  /** Half the width you can stand on, for wandering sideways. */
  half: number
}

export interface Foot {
  x: number; y: number; z: number; yaw: number
  /** Toe down is negative. */
  pitch: number
  on: boolean
  /** Share of the body on it, in g. */
  load: number
  hold: number
}

export interface Contact {
  foot: number; hold: number
  /** How fast hip and floor were closing, m/s. */
  speed: number
  /** Metres between where the floor was expected and where it is. Positive: it came early. Negative: it was missing. */
  surprise: number
  /** Seconds with nothing underneath. */
  air: number
  careful: boolean
  side: number
}

export const LEG = 0.86
export const BACK = 0.71
const REACH = 0.045
const G = 9.81
const STEP = 1 / 480

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
const smooth = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x) }
const quint = (x: number) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10) }
const bump = (t: number, at: number, w: number) => Math.exp(-(((t - at) / w) ** 2))
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const turn = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k

export function body(path: () => Hold[]) {
  const foot = (hold: number): Foot => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, on: true, load: 0.5, hold })
  const feet = [foot(0), foot(0)]
  let lead = 0
  let swinging = false
  let queued = 0
  let u = 0
  let T = 0.55
  let since = 9
  let pace = 0.62
  let holdFrom = 0
  let from = { x: 0, y: 0, z: 0, yaw: 0, hip: 0, hx: 0, hz: 0 }
  /** Where the program says the foot and the hip should be right now. */
  let planFoot = 0
  let planHip = 0
  let planHipV = 0
  let late = 0
  let air = 0
  let caught = 9
  let early = 0
  let jam = 0
  let yieldT = 9
  let soft = 0
  let slam = false
  let missing = false
  let careful = false
  let held = 0
  let pressing = false
  let acc = 0
  const land = new Set<(c: Contact) => void>()
  const lift = new Set<(foot: number) => void>()

  const b = {
    feet, leg: LEG, path,
    get lead() { return lead },
    get swinging() { return swinging },
    /** 0..1 through the swing. Past 1 the foot should have met something. */
    get u() { return u },
    get careful() { return careful },
    get air() { return air },
    get missing() { return missing },
    /** Index of the tread the leading foot is on or going to. */
    get at() { return feet[lead].hold },
    /** Continuous progress along the path in treads. */
    along: 0,
    hip: { x: 0, y: LEG, z: 0, vx: 0, vy: 0, vz: 0, ay: 0 },
    head: { x: 0, y: LEG + BACK, z: 0, vy: 0, ay: 0 },
    yaw: 0,
    /** Trunk lean along the heading, radians, forward positive, and how fast. */
    lean: 0, leanV: 0,
    roll: 0, rollV: 0,
    /** Where across the tread the walker likes to be, -1..1. */
    side: 0,
    /** 0 wary .. 1 walking without thinking. Grows with an even rhythm, dies in a miss. */
    trust: 0.35,
    /** Rises when something went wrong, decays over seconds. */
    alarm: 0,
    /** Even steps in a row. */
    even: 0,
    /** Set by the world: no more path. */
    get done() { return feet[lead].hold >= path().length - 1 && !swinging },
    get pace() { return pace },
    /** Seconds until the falling foot meets the floor, if it kept falling like this. */
    get toFloor() {
      if (!missing) return 9
      const f = feet[lead]
      const gap = f.y - path()[f.hold].y
      const v = -b.hip.vy
      return (-v + Math.sqrt(v * v + 2 * G * Math.max(0, gap))) / G
    },
    /** What the foot is about to do, for whoever needs a head start on it. Null when nothing is due. */
    soon(within: number): { in: number; speed: number; surprise: number; hold: number } | null {
      if (!swinging) return null
      const h = path()[feet[lead].hold]
      const surprise = h.y - believed()
      const v = -b.hip.vy
      if (missing) { const t = b.toFloor; return t <= within ? { in: t, speed: v + G * t, surprise, hold: feet[lead].hold } : null }
      if (careful) return null
      const last = Math.min(1, u + within / T)
      if (surprise > 0.03) {
        for (let k = u; k <= last; k += 0.01) if (k > 0.4 && track(k) <= h.y) return { in: (k - u) * T, speed: Math.max(0.2, v), surprise, hold: feet[lead].hold }
        return null
      }
      if (surprise < -0.03 || last < 1) return null
      return { in: (1 - u) * T, speed: Math.max(0.2, v), surprise, hold: feet[lead].hold }
    },
    onLand(f: (c: Contact) => void) { land.add(f) },
    onLift(f: (foot: number) => void) { lift.add(f) },
    press() {
      pressing = true
      held = 0
      if (swinging) { if (u > 0.3 || missing) queued = 1; return true }
      if (caught < 0.55) { queued = 1; return true }
      return begin()
    },
    release() { pressing = false; if (careful && swinging) commit() },
    /** Stand on this tread, both feet, nothing moving. */
    place(i: number) {
      const h = path()[i]
      for (let f = 0; f < 2; f++) {
        const k = f === lead ? i : Math.max(0, i - 1)
        const p = path()[k]
        stand(f, k, p)
        feet[f].on = true
        feet[f].load = 0.5
      }
      swinging = missing = careful = false
      queued = 0
      b.yaw = h.yaw
      Object.assign(b.hip, { x: h.x, z: h.z, y: h.y + LEG, vx: 0, vy: 0, vz: 0, ay: 0 })
      const p = path()[Math.max(0, i - 1)]
      b.hip.x = mix(p.x, h.x, 0.7); b.hip.z = mix(p.z, h.z, 0.7)
      Object.assign(b.head, { x: b.hip.x, z: b.hip.z, y: b.hip.y + BACK, vy: 0, ay: 0 })
      b.lean = b.leanV = b.roll = b.rollV = 0
      b.along = i
      yieldT = caught = 9
      since = 9
      u = 0
    },
    step(dt: number) {
      acc += Math.min(dt, 0.05)
      since += dt
      if (pressing) held += dt
      while (acc >= STEP) { acc -= STEP; tick(STEP) }
    },
  }

  const across = (f: number, h: Hold) => (f === 0 ? -1 : 1) * 0.085 + b.side * Math.max(0, h.half - 0.2)
  function spot(f: number, h: Hold, out: { x: number; z: number }) {
    const a = across(f, h)
    out.x = h.x + Math.cos(h.yaw) * a
    out.z = h.z - Math.sin(h.yaw) * a
    return out
  }
  const goal = { x: 0, z: 0 }
  function stand(f: number, k: number, h: Hold) {
    const p = spot(f, h, { x: 0, z: 0 })
    Object.assign(feet[f], { x: p.x, z: p.z, y: h.y, yaw: h.yaw, pitch: 0, hold: k })
  }

  const believed = () => { const h = path()[feet[lead].hold]; return h.belief ?? h.y }
  /** Height of the swinging foot, as programmed. */
  function track(k: number) {
    const clear = Math.max(from.y, feet[1 - lead].y) + mix(0.055, 0.03, b.trust)
    const fall = smooth((k - 0.4) / 0.6)
    return k < 0.41 ? mix(from.y, clear, smooth(k / 0.42)) : mix(clear, believed(), fall * 0.35 + fall * fall * 0.65)
  }

  function begin() {
    const next = feet[lead].hold + 1
    if (next >= path().length) return false
    const gap = since
    if (gap < 2.2) {
      const even = Math.abs(gap - pace) / pace
      b.even = even < 0.2 ? b.even + 1 : Math.max(0, b.even - 2)
      pace = mix(pace, clamp(gap, 0.34, 1.1), 0.45)
      b.trust = clamp(b.trust + (even < 0.2 ? 0.07 : -0.03))
    } else { b.even = 0; pace = mix(pace, 0.66, 0.5); b.trust = clamp(b.trust - 0.05) }
    since = 0
    lead = 1 - lead
    const f = feet[lead]
    f.hold = next
    f.on = false
    swinging = true
    missing = false
    careful = false
    early = 0
    u = 0
    air = 0
    late = 0
    held = 0
    const h = path()[next]
    const far = Math.hypot(h.x - f.x, h.z - f.z)
    T = clamp(pace * 0.8, 0.31, 0.6) * mix(1.08, 0.96, b.trust) * clamp(0.8 + far * 0.3, 0.85, 1.15)
    from = { x: f.x, y: f.y, z: f.z, yaw: f.yaw, hip: b.hip.y, hx: b.hip.x, hz: b.hip.z }
    holdFrom = b.along
    planHip = b.hip.y
    planFoot = f.y
    for (const g of lift) g(lead)
    return true
  }

  function commit() { careful = false }

  function touch(speed: number, surprise: number) {
    const f = feet[lead]
    const h = path()[f.hold]
    f.on = true
    f.y = h.y
    swinging = false
    yieldT = 0
    soft = careful ? 1 : 0
    slam = missing
    const wrong = Math.abs(surprise)
    if (wrong > 0.05 && !careful) {
      b.alarm = 1
      b.trust *= 0.15
      b.even = 0
      caught = 0
    } else if (wrong > 0.05) b.alarm = Math.max(b.alarm, 0.25)
    if (surprise > 0.05 && !careful) { early = 1; jam = 0 }
    const c: Contact = { foot: lead, hold: f.hold, speed, surprise, air, careful, side: b.side }
    missing = false
    careful = false
    for (const g of land) g(c)
  }

  function tick(dt: number) {
    const F = feet[lead]
    const R = feet[1 - lead]
    const H = b.hip
    const target = path()[F.hold]
    const ground = target.y
    const want = believed()
    caught += dt
    yieldT += dt
    jam += dt

    let up = 0
    if (swinging) {
      // held down: stop marching and feel for it with the toes
      if (!careful && pressing && held > 0.24 && u > 0.35 && u < 0.98 && !missing) careful = true
      const drop = Math.max(0, from.y - want)
      const rate = careful ? Math.min(1 / T, 0.24 / Math.max(0.12, drop + 0.06)) : 1 / T
      u += rate * dt
      const k = Math.min(u, 1)

      // the foot: up and out over the edge first, then down
      spot(lead, target, goal)
      const out = quint(k / 0.86)
      F.x = mix(from.x, goal.x, out)
      F.z = mix(from.z, goal.z, out)
      F.yaw = turn(from.yaw, target.yaw, smooth(k))
      const landing = want
      planFoot = track(k)
      if (careful && u > 1) planFoot = landing - (u - 1) * T * 0.24 / (rate * T)

      // the hip: the old leg folds and lowers it until the new one is long enough to be there
      const wasV = planHip
      const top = R.y + LEG
      const level = Math.max(0, 1 - Math.abs(R.y - want) / 0.08)
      const bottom = want + LEG + REACH * (1 - level * 0.8)
      const s = k * k * (0.62 + 0.38 * k)
      planHip = mix(from.hip, Math.min(top, bottom), s) + Math.sin(Math.PI * k) * 0.016 * level
      if (careful && u > 1) planHip = bottom - (landing - planFoot)
      planHipV = (planHip - wasV) / dt

      // the old leg lets go when the new foot should be taking over, whether or not it is
      const over = careful ? 0 : clamp((u - 0.94) * T / 0.075)
      const hold = 1 - smooth(over)
      const share = hold
      up = share * (G + 520 * (planHip - H.y) + 38 * (planHipV - H.vy))
      up = clamp(up, 0, 26)
      R.load = up / G
      F.load = 0

      // feet and ground
      if (!missing && u >= 1 && !careful && want - ground > 0.03) missing = true
      if (missing) {
        air += dt
        late += dt
        // nothing there: the leg stays as long as it was, and goes down with the rest of the body
        F.y = Math.min(planFoot, H.y - (LEG + REACH * 0.4))
        F.pitch = mix(F.pitch, -0.5, 1 - Math.exp(-dt * 14))
      } else {
        F.y = planFoot
        F.pitch = mix(-0.55, -0.3, k) * Math.sin(Math.PI * clamp(k * 0.96)) * (drop > 0.05 ? 1 : 0.5) - (drop > 0.05 ? 0.16 * smooth((k - 0.5) * 2) : -0.14 * smooth((k - 0.6) * 2.5))
      }
      if (F.y <= ground + 0.0005 && k > 0.4) {
        const v = missing ? -H.vy : early ? 0 : Math.max(0.2, -H.vy)
        touch(v, ground - want)
        up = 0
      } else if (!missing && !careful && u >= 1 && want - ground <= 0.03) {
        touch(Math.max(0.2, -H.vy), ground - want)
      }
      if (missing || swinging) { H.ay = up - G }
    }

    if (!swinging) {
      // Both feet down. The new leg takes the weight, gives at the knee, and stands up again.
      const y0 = F.y
      const len = H.y - y0
      const t = yieldT
      // The program has not heard yet: for a moment the leg goes on reaching for a floor that is already here.
      const jolt = early > 0 && jam < 0.06 && H.vy < 0.3
      if (early && !jolt && jam < 0.06) jam = 0.06
      let k = 0
      let c = 0
      let rest = LEG
      if (jolt) {
        rest = len + 0.006 + (jam / T) * 0.4
        k = 1700
        c = 26
      } else {
        const wrong = caught < 1.7
        const give = bump(t, 0.15, 0.12) * (soft ? 0.008 : 0.034)
        // Caught off guard, it folds, stays folded while the hand finds the rail, and only then stands up.
        const crouch = wrong ? (early ? 0.05 : 0.15) * (1 - smooth((caught - 0.5) / 1.15)) : 0
        const w = wrong ? mix(early ? 17 : 14, 10, smooth((caught - 0.25) / 0.3)) : soft ? 10 : 14
        const z = wrong ? mix(0.5, 1, smooth((caught - 0.2) / 0.3)) : soft ? 0.95 : 0.6
        k = w * w
        c = 2 * z * w
        rest = LEG - give - crouch
      }
      const ready = soft ? smooth(t / 0.3) : clamp(t / (early || slam ? 0.02 : 0.06))
      const share = jolt ? 1 : ready
      // Behind it the old leg is still there for a moment, and simply stands there when we stop.
      const behind = clamp(1 - t / (soft ? 0.34 : 0.13)) * (caught < 0.5 ? 0.2 : 1)
      let push = (G + k * (rest - len)) * share - c * H.vy * Math.max(share, 0.3)
      // A straight leg has no give in it: the first hundredths go through bone, then the knee remembers to fold.
      if (slam && t < 0.05) push = 41 * smooth(t / 0.012)
      push = clamp(push, 0, jolt ? 44 : 46)
      const back = behind * (1 - share) * G
      up = push + back
      F.load = push / G
      R.load = back / G + smooth((t - 0.5) / 0.6) * 0.28
      F.load -= smooth((t - 0.5) / 0.6) * 0.28
      F.pitch *= Math.exp(-dt * 22)
      R.pitch = mix(R.pitch, 0, 1 - Math.exp(-dt * 10))
      if (early && jam > 0.9) early = 0
      H.ay = up - G
      if (queued && t > (caught < 0.6 ? 0.5 : 0.07)) { queued = 0; begin(); held = 0 }
    } else {
      R.pitch = mix(R.pitch, -0.42 * smooth((u - 0.45) / 0.5) * (missing ? 1.3 : 1), 1 - Math.exp(-dt * 24))
    }

    H.vy += H.ay * dt
    H.y += H.vy * dt

    // Over the ground: carried from foot to foot. In the air it just keeps going.
    const k = swinging ? smooth(Math.min(u, 1) * 0.92) * 0.82 : 0.82
    const settle = swinging ? k : mix(0.82, since > 1.2 ? 0.7 : 0.86, smooth(yieldT / 0.5))
    const rx = R.x, rz = R.z
    let gx = mix(rx, F.x, settle)
    let gz = mix(rz, F.z, settle)
    if (swinging) {
      spot(lead, target, goal)
      const lean = smooth(u / 0.3) * (1 - smooth((u - 0.55) / 0.45))
      gx = mix(mix(from.hx, rx, lean * 0.3), goal.x, k)
      gz = mix(mix(from.hz, rz, lean * 0.3), goal.z, k)
    }
    if (missing) {
      H.vx *= Math.exp(-dt * 0.6); H.vz *= Math.exp(-dt * 0.6)
    } else {
      const w = early && jam < 0.25 ? 26 : swinging ? 17 : 11
      H.vx += (w * w * (gx - H.x) - 1.75 * w * H.vx) * dt
      H.vz += (w * w * (gz - H.z) - 1.75 * w * H.vz) * dt
    }
    H.x += H.vx * dt
    H.z += H.vz * dt

    // The back is a stiff spring with a heavy head on it, so a knock arrives late and rings once.
    const D = b.head
    const wb = 34
    D.ay = wb * wb * (H.y + BACK - D.y) - 2 * 0.36 * wb * (D.vy - H.vy)
    D.vy += D.ay * dt
    D.y += D.vy * dt

    // Trunk: falls forward when the feet stop or vanish, and is pulled back.
    const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw)
    const drive = missing ? 13 * smooth(air / 0.1) : early && jam < 0.1 ? 22 : 0
    const wl = missing ? 2 : caught < 1 ? 7.5 : 7
    const pose = 0.035 + 0.05 * b.alarm + (swinging ? 0.012 : 0)
    b.leanV += (wl * wl * (pose - b.lean) - 1.25 * wl * b.leanV + drive) * dt
    b.lean += b.leanV * dt
    const side = (lead === 0 ? 1 : -1) * (swinging ? Math.sin(Math.PI * Math.min(1, u)) : -0.35 * Math.exp(-yieldT * 3))
    const wr = 9
    b.rollV += (wr * wr * (side * 0.011 * (missing ? 2.5 : 1) - b.roll) - 1.3 * wr * b.rollV) * dt
    b.roll += b.rollV * dt
    D.x = H.x + fx * Math.sin(b.lean) * BACK
    D.z = H.z + fz * Math.sin(b.lean) * BACK

    b.along = swinging ? mix(holdFrom, F.hold, smooth(Math.min(u, 1))) : mix(b.along, F.hold, 1 - Math.exp(-dt * 12))
    b.yaw = turn(b.yaw, target.yaw, 1 - Math.exp(-dt * 4.2))
    b.alarm = Math.max(0, b.alarm - dt * (b.alarm > 0.5 ? 0.22 : 0.12))
  }

  return b
}
export type Body = ReturnType<typeof body>
