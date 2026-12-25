import { CELL, COUNT, D, GRID, HALF, LAYERS_Y, MAX_CAPS, MOUTH, RIM, SKIN } from './units'

const f = (x: number) => x.toFixed(7)

export const STATS = 128
/** The part the page reads back: totals, a count per column, deposits per column. */
export const STATS_READ = STATS + GRID * GRID * 2
/** After it, the highest grain over the bed in every column, for the GPU's own use. */
export const STATS_SIZE = STATS + GRID * GRID * 3

const common = /* wgsl */ `
const N = ${COUNT}u;
const D = ${f(D)};
const R = ${f(D / 2)};
const CELL = ${f(CELL)};
const HALF = ${f(HALF)};
const G = ${GRID};
const GY = ${LAYERS_Y};
const MOUTH = ${f(MOUTH)};
const RIM = ${f(RIM)};
const FREE = 0u; const ASLEEP = 1u; const RIDING = 2u; const CLINGING = 3u; const PARKED = 4u;
const WAKE = 8u;
const COLS = ${STATS}u;
const DEPOSIT = ${STATS + GRID * GRID}u;
const TOPS = ${STATS + GRID * GRID * 2}u;
const TALL = 100000.0;

struct Cap { a0: vec4f, b0: vec4f, a1: vec4f, b1: vec4f, q0: vec4f, q1: vec4f }
struct Frame {
  dt: f32, time: f32, moving: f32, grip: f32,
  lo: vec4f, hi: vec4f,
  caps: u32, sites: u32, frame: u32, flags: u32,
  cling: f32, slick: f32, settle: f32, spare: f32,
  cap: array<Cap, ${MAX_CAPS}>,
}
struct Step { f0: f32, f1: f32, h: f32, last: f32 }

fn hash(x: u32) -> u32 { var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }
fn rnd(x: u32) -> f32 { return f32(hash(x)) / 4294967295.0; }
fn turn(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn qmul(a: vec4f, b: vec4f) -> vec4f { return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
fn cellOf(p: vec3f) -> vec3i { return vec3i(floor(p / CELL)); }
fn slot(c: vec3i) -> u32 { return u32((c.x & ${GRID - 1}) + ((c.z & ${GRID - 1}) << 7u) + ((c.y & ${LAYERS_Y - 1}) << 14u)); }
fn mouthAt(p: vec2f) -> f32 { let a = atan2(p.y, p.x); return MOUTH * (1.0 + 0.022 * cos(2.0 * a + 0.7) + 0.013 * cos(3.0 * a + 2.0) + 0.006 * cos(7.0 * a + 1.1)); }
fn column(p: vec2f) -> u32 { let c = clamp(vec2i(floor((p + HALF) / CELL)), vec2i(0), vec2i(G - 1)); return u32(c.x + c.y * G); }
`

const bedFn = /* wgsl */ `
// height, slope in x, slope in z, and how far the column rose this frame
fn bedAt(p: vec2f, t: f32) -> vec4f {
  let g = (p + HALF) / CELL - 0.5;
  let i = clamp(vec2i(floor(g)), vec2i(0), vec2i(G - 2));
  let k = clamp(g - vec2f(i), vec2f(0.0), vec2f(1.0));
  let o = i.x + i.y * G;
  let a = bed[o]; let b = bed[o + 1]; let c = bed[o + G]; let d = bed[o + G + 1];
  let ha = mix(a.x, a.y, t); let hb = mix(b.x, b.y, t); let hc = mix(c.x, c.y, t); let hd = mix(d.x, d.y, t);
  let h = mix(mix(ha, hb, k.x), mix(hc, hd, k.x), k.y);
  let rise = mix(mix(a.y - a.x, b.y - b.x, k.x), mix(c.y - c.x, d.y - d.x, k.x), k.y);
  return vec4f(h, mix(hb - ha, hd - hc, k.y) / CELL, mix(hc - ha, hd - hb, k.x) / CELL, rise);
}
`

const arming = /* wgsl */ `
// Where the arm goes into the rice: x and z in lo.w and hi.w. grip below 1 is how much the heap round it is still
// giving way, and 1 more for the one frame in which the surface breaks.
fn giving() -> f32 { return fract(F.grip); }
fn nearArm(p: vec3f) -> f32 { return max(0.0, 1.0 - distance(p.xz, vec2f(F.lo.w, F.hi.w)) / 0.062); }
`

const skinAt = /* wgsl */ `
fn skinAt(i: u32) -> vec2f {
  let side = 157u;
  let c = vec2f(f32(i % side), f32(i / side)) + vec2f(rnd(i * 3u), rnd(i * 3u + 1u)) * 0.9;
  return (c / f32(side) - 0.5) * MOUTH * 2.08;
}
`

export const integrate = /* wgsl */ `${common}
@group(0) @binding(0) var<storage, read_write> P: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> Q: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> V: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> S: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read> bed: array<vec2f>;
@group(0) @binding(5) var<uniform> F: Frame;
@group(1) @binding(0) var<uniform> T: Step;
${bedFn}${arming}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let s = atomicLoad(&S[i]);
  let st = s & 7u;
  if (st == PARKED) { return; }
  var p = P[i];
  if (st == RIDING || st == CLINGING) {
    let c = F.cap[(s >> 16u) & 63u];
    let v = V[i];
    let q = normalize(mix(c.q0, c.q1, T.f1));
    let at = mix(mix(c.a0.xyz, c.b0.xyz, v.w), mix(c.a1.xyz, c.b1.xyz, v.w), T.f1) + turn(q, v.xyz);
    Q[i] = p;
    P[i] = vec4f(at, p.w);
    return;
  }
  if (st == ASLEEP) {
    var wake = (s & WAKE) != 0u;
    // A sleeper rides the bed up and down. Only a drop, or a slope it could not lie on, wakes it.
    let b = bedAt(p.xz, T.f1);
    let shift = b.x - p.w;
    if (length(p.xz) < MOUTH * 1.03) {
      if (shift < -0.0005 || shift > 0.0009 || (F.settle < 0.5 && b.y * b.y + b.z * b.z > 0.36 && abs(b.w) > 0.00004)) { wake = true; }
      else { p = vec4f(p.x, p.y + shift, p.z, b.x); P[i] = p; }
    }
    if (!wake && F.moving > 0.0 && all(p.xyz > F.lo.xyz) && all(p.xyz < F.hi.xyz)) {
      for (var k = 0u; k < F.caps; k++) {
        let c = F.cap[k];
        let ba = c.b1.xyz - c.a1.xyz;
        let u = clamp(dot(p.xyz - c.a1.xyz, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
        if (distance(p.xyz, c.a1.xyz + ba * u) < mix(c.a1.w, c.b1.w, u) + D) { wake = true; break; }
      }
    }
    let d = nearArm(p.xyz);
    if (giving() > 0.0 && d > 0.0 && p.y > b.x + D * 0.3) {
      // It lets go in patches, a sector at a time, never all round at once.
      let a = atan2(p.z - F.hi.w, p.x - F.lo.w);
      let patchAt = u32(floor((a + 3.1416) * 1.9 + 7.0 * rnd(u32(F.time * 0.7)))) + 31u * u32(floor(F.time * 3.4));
      if (rnd(patchAt) < 0.25 + 0.6 * giving() && rnd(i * 7u + F.frame) < 0.2 * d) { wake = true; }
    }
    if (F.grip >= 1.0 && d > 0.5 && p.y > b.x) { wake = true; }
    if (!wake) { Q[i] = p; return; }
    atomicStore(&S[i], FREE);
    V[i] = vec4f(0.0);
  }
  var v = V[i].xyz;
  if (F.grip >= 1.0 && T.f0 < 0.001) {
    let d = nearArm(p.xyz);
    if (d > 0.5 && rnd(i * 17u + F.frame) < 0.45) {
      let away = normalize(vec2f(p.x - F.lo.w, p.z - F.hi.w) + vec2f(1e-5, 0.0));
      v += vec3f(away.x * 0.14, 0.2 + 0.45 * rnd(i * 23u + F.frame), away.y * 0.14) * (d * 2.0 - 0.5);
      V[i] = vec4f(v, 1.0);
    }
  }
  v.y -= 9.81 * T.h;
  v *= 1.0 - 0.25 * T.h;
  let sp = length(v);
  if (sp > 3.0) { v *= 3.0 / sp; }
  // Lift what the bed has swallowed before anything moves, so that it gains no speed from it.
  let b = bedAt(p.xz, T.f0);
  let r = length(p.xz);
  if (r < MOUTH * 1.05) {
    let n = normalize(vec3f(-b.y, 1.0, -b.z));
    let pen = (b.x + R - p.y) * n.y;
    if (pen > 0.0) { p = vec4f(p.xyz + n * min(pen, 0.0007), p.w); }
  }
  Q[i] = p;
  P[i] = vec4f(p.xyz + v * T.h, p.w);
}`

export const insert = /* wgsl */ `${common}
@group(0) @binding(0) var<storage, read_write> P: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> S: array<atomic<u32>>;
@group(0) @binding(2) var<storage, read_write> count: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read_write> items: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let s = atomicLoad(&S[i]) & 7u;
  if (s == PARKED || s == CLINGING) { return; }
  let c = slot(cellOf(P[i].xyz));
  let k = atomicAdd(&count[c], 1u);
  if (k < 4u) { items[c * 4u + k] = i; }
}`

export const solve = /* wgsl */ `${common}
@group(0) @binding(0) var<storage, read_write> P: array<vec4f>;
@group(0) @binding(1) var<storage, read> Q: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> S: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read> count: array<u32>;
@group(0) @binding(4) var<storage, read> items: array<u32>;
@group(0) @binding(5) var<storage, read> bed: array<vec2f>;
@group(0) @binding(6) var<storage, read_write> C: array<vec4f>;
@group(0) @binding(7) var<uniform> F: Frame;
@group(1) @binding(0) var<uniform> T: Step;
${bedFn}${arming}
const REACH = D * 1.03;
fn rub(rel: vec3f, n: vec3f, load: f32, still: f32, slide: f32) -> vec3f {
  let t = rel - n * dot(rel, n);
  let l = length(t);
  if (l < 1e-8) { return vec3f(0.0); }
  if (l < still * load) { return -t; }
  return -t * min(slide * load / l, 1.0);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let s = atomicLoad(&S[i]) & 7u;
  if (s != FREE) { return; }
  var p = P[i].xyz;
  let q = Q[i].xyz;
  let mine = p - q;
  // Only a grain that is really going somewhere wakes a sleeper, or one nudge in a corner would rouse the whole sack.
  let quick = dot(C[i].xyz, C[i].xyz) > mix(0.0081, 0.16, F.settle);
  // Just landed, it skitters on before it finds its place. And a heap that is giving way has no grip on itself.
  let grip = (1.0 - 0.72 * clamp(C[i].w, 0.0, 1.0)) * (1.0 - 0.6 * min(1.0, giving() * nearArm(P[i].xyz) * 2.0));
  var push = vec3f(0.0);
  var hits = 0.0;
  var normal = vec3f(0.0);
  let c = cellOf(p);
  for (var y = -1; y <= 1; y++) { for (var z = -1; z <= 1; z++) { for (var x = -1; x <= 1; x++) {
    let o = slot(c + vec3i(x, y, z));
    let m = min(count[o], 4u);
    for (var k = 0u; k < m; k++) {
      let j = items[o * 4u + k];
      if (j == i) { continue; }
      let pj = P[j].xyz;
      let d = p - pj;
      let l2 = dot(d, d);
      if (l2 >= REACH * REACH || l2 < 1e-12) { continue; }
      let l = sqrt(l2);
      let n = d / l;
      let pen = max(D - l, 0.0);
      let other = atomicLoad(&S[j]) & 7u;
      let share = select(1.0, 0.5, other == FREE);
      push += n * pen * share;
      push += rub(mine - (pj - Q[j].xyz), n, pen + 0.00005, 0.75 * grip, 0.55 * grip) * share;
      normal += n;
      hits += 1.0;
      if (other == ASLEEP && quick) { atomicOr(&S[j], WAKE); }
    }
  } } }
  if (hits > 0.0) {
    push *= 1.35 / max(hits, 1.35);
    let l = length(push);
    if (l > D * 0.3) { push *= D * 0.3 / l; }
    p += push;
  }

  // the jute: a rolled rim, and cloth below it
  let r = length(p.xz);
  let edge = mouthAt(p.xz);
  let out = p.xz / max(r, 1e-5);
  let a = atan2(p.z, p.x);
  let top = 0.0025 * cos(2.0 * a + 2.2) + 0.002 * cos(5.0 * a);
  let mid = edge + RIM * 0.85;
  if (p.y < top && r < mid) {
    let over = r - (edge - R);
    if (over > 0.0) { let n = vec3f(-out.x, 0.0, -out.y); p += n * over; p += rub(p - q, n, over + 0.00005, 0.8, 0.6); normal += n; hits += 1.0; }
  } else {
    let e = vec2f(r - mid, p.y - top);
    let l = length(e);
    let pen = RIM + R - l;
    if (pen > 0.0 && l > 1e-5) {
      let n = normalize(vec3f(out.x * e.x, e.y, out.y * e.x));
      p += n * pen; p += rub(p - q, n, pen + 0.00006, 0.95, 0.75); normal += n; hits += 1.0;
    }
  }
  if (r < edge * 1.01) {
    let b = bedAt(p.xz, T.f1);
    let n = normalize(vec3f(-b.y, 1.0, -b.z));
    let pen = (b.x + R - p.y) * n.y;
    if (pen > -0.00003) {
      p += n * clamp(pen, 0.0, 0.0012);
      p += rub(p - q - vec3f(0.0, b.w * (T.f1 - T.f0), 0.0), n, min(max(pen, 0.0), 0.001) + 0.00004, 0.72 * grip, 0.54 * grip);
      normal += n * 1.5; hits += 1.0;
    }
  }
  var skin = 0.0;
  if (all(p > F.lo.xyz - 0.004) && all(p < F.hi.xyz + 0.004)) {
    for (var k = 0u; k < F.caps; k++) {
      let cap = F.cap[k];
      let a1 = mix(cap.a0.xyz, cap.a1.xyz, T.f1);
      let b1 = mix(cap.b0.xyz, cap.b1.xyz, T.f1);
      let ba = b1 - a1;
      let u = clamp(dot(p - a1, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
      let near = a1 + ba * u;
      let d = p - near;
      let l = length(d);
      let pen = mix(cap.a1.w, cap.b1.w, u) + R * 0.8 - l;
      if (pen > -0.0001 && l > 1e-6) {
        let n = d / l;
        let was = mix(mix(cap.a0.xyz, cap.a1.xyz, T.f0), mix(cap.b0.xyz, cap.b1.xyz, T.f0), u);
        p += n * clamp(pen, 0.0, 0.004);
        p += rub(p - q - (near - was), n, min(max(pen, 0.0), 0.0009) + 0.00005, select(0.56, 0.14, f32(k) == F.slick), select(0.36, 0.1, f32(k) == F.slick));
        normal += n * 4.0; hits += 1.0; skin = 1.0;
      }
    }
  }
  P[i] = vec4f(p, P[i].w);
  C[N + i] = vec4f(normal, hits + skin * 100.0);
}`

export const finish = /* wgsl */ `${common}
@group(0) @binding(0) var<storage, read_write> P: array<vec4f>;
@group(0) @binding(1) var<storage, read> Q: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> V: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> S: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> stats: array<atomic<i32>>;
@group(0) @binding(5) var<uniform> F: Frame;
@group(1) @binding(0) var<uniform> T: Step;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if ((atomicLoad(&S[i]) & 7u) != FREE) { return; }
  let p = P[i];
  let q = Q[i];
  let c = V[N + i];
  var v = (p.xyz - q.xyz) / T.h;
  if (c.w > 0.5) {
    let hit = length(v - V[i].xyz + vec3f(0.0, 9.81 * T.h, 0.0));
    if (hit > 0.07) {
      // Grains at rest are nudged by the solver too. Only one that was going somewhere makes a sound.
      let pace = max(length(v), length(V[i].xyz));
      if (pace > 0.09) {
        atomicAdd(&stats[4], 1);
        atomicAdd(&stats[5], i32(hit * 1000.0));
        let g = clamp(vec2i((p.xz + HALF) / (HALF * 0.25)), vec2i(0), vec2i(7));
        atomicAdd(&stats[u32(16 + g.x + g.y * 8)], 1);
      }
      // Rice is hard. What drops from a height skips once.
      let fall = -V[i].y;
      if (fall > 0.5 && c.w < 90.0 && hit > fall * 0.45) {
        let n = normalize(c.xyz + vec3f(rnd(i * 7u + F.frame) - 0.5, 0.35, rnd(i * 13u + F.frame) - 0.5));
        v += n * fall * (0.17 + 0.16 * rnd(i * 3u + 5u));
      }
    }
    v *= 0.988;
    // Contact may stop a grain at once but only hurries it along gently, or a pushed heap turns to popcorn.
    let now = length(v);
    let most = max(length(V[i].xyz) + 0.045, 0.06);
    if (now > most) { v *= most / now; }
    if (dot(v, v) < 0.00012) { v = vec3f(0.0); P[i] = q; }
  }
  var life = V[i].w;
  if (c.w > 0.5) { life = max(0.0, life - T.h * 2.4); } else if (v.y < -0.45) { life = 1.0; }
  V[i] = vec4f(v, life);
}`

export const count = /* wgsl */ `${common}
@group(0) @binding(0) var<storage, read> P: array<vec4f>;
@group(0) @binding(1) var<storage, read> S: array<u32>;
@group(0) @binding(2) var<storage, read_write> stats: array<atomic<i32>>;
@group(0) @binding(3) var<storage, read> bed: array<vec2f>;
${bedFn}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let s = S[id.x] & 7u;
  if (s == PARKED || s == CLINGING || s == RIDING) { return; }
  // One the bed has risen over covers nothing.
  let over = P[id.x].y - bedAt(P[id.x].xz, 1.0).x;
  if (over < -D * 0.3) { return; }
  if (over < 0.03) { atomicMax(&stats[TOPS + column(P[id.x].xz)], i32(over * TALL)); }
  atomicAdd(&stats[COLS + column(P[id.x].xz)], 1);
}`

/** Once a frame: tumble, fall asleep, trade grains with the bed, cling. */
export const settle = /* wgsl */ `${common}
@group(0) @binding(0) var<storage, read_write> P: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> B: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> V: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> S: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> O: array<vec4f>;
@group(0) @binding(5) var<storage, read> bed: array<vec2f>;
@group(0) @binding(6) var<storage, read_write> stats: array<atomic<i32>>;
@group(0) @binding(7) var<storage, read> sites: array<vec4f>;
@group(0) @binding(8) var<uniform> F: Frame;
${bedFn}
fn thick(p: vec2f) -> f32 {
  let c = vec2i(floor((p + HALF) / CELL));
  var n = 0; var m = 0;
  for (var z = -2; z <= 2; z++) { for (var x = -2; x <= 2; x++) {
    let k = c + vec2i(x, z);
    if (any(k < vec2i(0)) || any(k >= vec2i(G))) { continue; }
    n += atomicLoad(&stats[COLS + u32(k.x + k.y * G)]); m++;
  } }
  return f32(n) / f32(max(m, 1));
}
// Near the edge only what lies on the cloth itself or low on the rice may stay. Rice does not hold as lace.
fn settled(p: vec3f, bed: f32, r: f32) -> bool {
  if (r < MOUTH * 0.92) { return p.y < bed + 0.022; }
  let edge = mouthAt(p.xz);
  if (r < edge && p.y < bed + D * 2.7) { return true; }
  let a = atan2(p.z, p.x);
  let e = vec2f(r - edge - RIM * 0.85, p.y - 0.0025 * cos(2.0 * a + 2.2) - 0.002 * cos(5.0 * a));
  return length(e) - RIM < D * 1.1;
}
fn park(i: u32) {
  atomicStore(&S[i], PARKED);
  P[i] = vec4f(0.0, -9.0, 0.0, 0.0); B[i] = P[i];
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let s = atomicLoad(&S[i]);
  let st = s & 7u;
  let was = B[i].xyz;
  let p = P[i];
  let seed = i * 1973u + F.frame * 9277u;
  // Long after the hand has gone what lies, lies. Tidying the rim for ever would keep the whole sack awake.
  let late = (F.flags & 2u) != 0u;

  if (st == PARKED) {
    atomicAdd(&stats[7], 1);
    if (F.sites > 0u) {
      let k = u32(atomicAdd(&stats[9], 1));
      if (k < F.sites) {
        let q = sites[k];
        let c = F.cap[0];
        V[i] = vec4f(q.xyz, 0.0);
        P[i] = vec4f(c.a1.xyz + turn(c.q1, q.xyz), 0.0); B[i] = P[i];
        atomicStore(&S[i], RIDING);
        return;
      }
    }
    // Quick to cover what the hand lays bare, slow once it has gone: many at once drop the bed under the rest.
    if (F.spare > 0.0 && !late && rnd(seed) < mix(0.1, 0.03, F.settle)) {
      let r = sqrt(rnd(seed + 1u)) * MOUTH; let a = rnd(seed + 2u) * 6.2831853;
      let at = vec2f(cos(a), sin(a)) * r;
      let mask = r < mouthAt(at) - D;
      if (mask && thick(at) < 3.35) {
        let b = bedAt(at, 1.0);
        // On top, where there is room. Slipped in underneath it would only be squeezed flat.
        let on = f32(atomicLoad(&stats[TOPS + column(at)])) / TALL;
        P[i] = vec4f(at.x, b.x + on + D * 0.55, at.y, 0.0); B[i] = P[i]; V[i] = vec4f(0.0); V[N + i] = vec4f(0.0);
        let turnBy = rnd(seed + 8u) * 3.14159; let lean = (rnd(seed + 9u) - 0.5) * 0.4;
        let n = normalize(vec3f(-b.y, 1.0, -b.z));
        O[i] = normalize(qmul(normalize(vec4f(n.z, 0.0, -n.x, 1.0 + n.y)), qmul(vec4f(0.0, sin(turnBy), 0.0, cos(turnBy)), vec4f(0.0, 0.0, sin(lean), cos(lean)))));
        O[N + i] = vec4f(0.0, 0.0, 0.0, O[N + i].w);
        atomicAdd(&stats[DEPOSIT + column(at)], -1);
        atomicStore(&S[i], FREE);
      }
    }
    return;
  }

  let c = V[N + i];
  let b = bedAt(p.xz, 1.0);
  let r = length(p.xz);

  if (st == RIDING || st == CLINGING) {
    let cap = F.cap[(s >> 16u) & 63u];
    O[i] = normalize(qmul(qmul(cap.q1, vec4f(-cap.q0.xyz, cap.q0.w)), O[i]));
    B[i] = vec4f(was, 0.0); B[i] = p;
    if (st == CLINGING) { atomicAdd(&stats[12], 1); }
    if (st == RIDING) {
      atomicAdd(&stats[10], 1);
      if ((F.flags & 1u) != 0u || p.y > b.x + R) { atomicStore(&S[i], FREE); V[i] = vec4f((p.xyz - was) / F.dt, 0.0); }
    } else {
      let left = c.w - F.dt;
      V[N + i] = vec4f(c.xyz, left);
      if (left < 0.0 || p.y < b.x) { atomicStore(&S[i], FREE); V[i] = vec4f((p.xyz - was) / F.dt * 0.5, 0.0); V[N + i] = vec4f(0.0); }
    }
    return;
  }
  if (st == ASLEEP) {
    if ((!late && rnd(seed) < mix(0.05, 0.006, F.settle) && p.y - b.x < D * 0.95 && r < MOUTH && thick(p.xz) > 4.7)) { atomicAdd(&stats[DEPOSIT + column(p.xz)], 1); park(i); }
    else if (p.y < b.x - D && r < MOUTH * 0.98) { atomicAdd(&stats[14], 1); park(i); }
    else {
      B[i] = p;
      if (!late && r > MOUTH * 0.92 && !settled(p.xyz, b.x, r)) { atomicStore(&S[i], FREE); V[i] = vec4f(0.0); V[N + i] = vec4f(0.0); }
    }
    return;
  }

  // --- free
  if (p.y < -0.16) { park(i); return; }
  // Swallowed. Giving its volume back right here would lift the bed over its neighbours, and theirs over the next.
  if (p.y < b.x - D * 1.4 && r < MOUTH * 0.98) { atomicAdd(&stats[14], 1); park(i); return; }
  let step = p.xyz - was;
  let v = step / F.dt;
  let speed = length(v);
  B[i] = p;
  atomicAdd(&stats[0], 1);
  atomicAdd(&stats[6], i32(min(speed, 2.0) * 1000.0));
  let touching = c.w > 0.5;
  let onSkin = c.w > 90.0;
  if (!touching) { atomicAdd(&stats[8], 1); }
  if (p.y > b.x + 0.03 || r > MOUTH * 1.12) { atomicAdd(&stats[13], 1); }
  if (onSkin) { atomicAdd(&stats[2], 1); atomicAdd(&stats[3], i32(min(speed, 2.0) * 1000.0)); }
  if (p.y > b.x + 0.02 && all(p.xyz > F.lo.xyz - 0.012) && all(p.xyz < F.hi.xyz + vec3f(0.012, 0.03, 0.012))) { atomicAdd(&stats[11], 1); }

  // tumbling
  var w = O[N + i].xyz;
  let q = O[i];
  let axis = turn(q, vec3f(1.0, 0.0, 0.0));
  if (touching) {
    var n = c.xyz;
    let nl = length(n);
    n = select(vec3f(0.0, 1.0, 0.0), n / max(nl, 1e-5), nl > 0.6);
    if (!onSkin) { n = normalize(n + vec3f(-b.y, 1.0, -b.z) * 0.8); }
    let roll = cross(n, v) / D * 0.9;
    let rl = length(roll);
    let rolled = roll * min(1.0, 38.0 / max(rl, 1e-4));
    w = mix(w, rolled, 0.35) * 0.9;
    // A long grain lies down, but never quite flat.
    let lean = (rnd(i * 31u) - 0.5) * 0.75 * select(1.0, 0.12, onSkin);
    let up = dot(axis, n) - lean;
    let fix = cross(axis, axis - n * up);
    w += fix * select(6.0, 26.0, onSkin) * clamp(speed * 12.0 + select(0.0, 0.6, onSkin), 0.0, 1.0);
    w *= clamp(speed * 40.0 + select(0.0, 1.0, onSkin), 0.0, 1.0);
  } else {
    // End over end, each at its own pace, about a line that stays where it is.
    var line = vec3f(rnd(i * 5u + 1u), rnd(i * 5u + 2u), rnd(i * 5u + 3u)) - 0.5;
    line -= axis * dot(line, axis);
    let much = 7.0 + 17.0 * rnd(i * 41u);
    w = mix(w, line / max(length(line), 1e-4) * much, 0.16 * smoothstep(0.15, 0.6, speed));
  }
  let wl = length(w);
  if (wl > 1e-3) {
    // The turning is damped once a frame, so it must not see a long one: it would swing past lying flat for ever.
    let half = min(wl * min(F.dt, 0.0167), 0.9) * 0.5;
    O[i] = normalize(qmul(vec4f(w / wl * sin(half), cos(half)), q));
  }
  O[N + i] = vec4f(w, O[N + i].w);

  // sleep
  var calm = (s >> 8u) & 255u;
  var stay = p.xyz;
  // On the rim, or standing on others, a grain must be allowed to topple first.
  let lies = p.y < b.x + D * 3.0 && r < MOUTH * 0.95;
  if (speed < select(0.024, mix(0.024, 0.12, F.settle), lies) && touching) {
    calm += 1u;
    // The solver never quite agrees with itself, and a heap would creep for ever. Rice stops dead.
    if (!onSkin) { stay = was; P[i] = vec4f(stay, p.w); B[i] = P[i]; V[i] = vec4f(0.0); }
  } else { calm = select(0u, calm - 3u, calm > 3u && speed < 0.05 + 0.1 * F.settle); }
  // Never up on a hand, however still it is held: the hand will leave and the grain would stay in the air.
  let grounded = settled(p.xyz, b.x, r) || (late && touching && r < MOUTH * 1.12);
  // What stands on other grains out there gets a push, and if that does not bring it down it goes.
  if (!grounded && !onSkin && r > MOUTH * 0.92) {
    calm = min(calm, 200u);
    if (calm == 26u && rnd(seed + 11u) < 0.5) { V[i] = vec4f(-p.x / r * 0.2, 0.12, -p.z / r * 0.2, 0.6); }
    else if (calm >= 26u) { atomicAdd(&stats[14], 1); park(i); return; }
  }
  if (calm > select(10u, 5u, F.settle > 0.5) && grounded && !(onSkin && F.moving > 0.0)) {
    P[i] = vec4f(stay, b.x);
    V[i] = vec4f(0.0); O[N + i] = vec4f(0.0, 0.0, 0.0, O[N + i].w);
    atomicStore(&S[i], ASLEEP);
    return;
  }
  // a few stay on the skin when the hand leaves
  if (onSkin && F.cling > 0.0 && p.y > b.x + 0.004 && rnd(seed + 3u) < F.cling) {
    var best = 1e9; var at = 0u; var along = 0.0; var foot = vec3f(0.0);
    for (var k = 0u; k < F.caps; k++) {
      let cap = F.cap[k];
      let ba = cap.b1.xyz - cap.a1.xyz;
      let u = clamp(dot(p.xyz - cap.a1.xyz, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
      let near = cap.a1.xyz + ba * u;
      let gap = distance(p.xyz, near) - mix(cap.a1.w, cap.b1.w, u);
      if (gap < best) { best = gap; at = k; along = u; foot = near; }
    }
    let cap = F.cap[at];
    let off = p.xyz - foot;
    let k = max(length(off), 1e-5);
    let sunk = off / k * (k - 0.0007);
    V[i] = vec4f(turn(vec4f(-cap.q1.xyz, cap.q1.w), sunk), along);
    V[N + i] = vec4f(0.0, 0.0, 0.0, 0.4 + pow(rnd(seed + 4u), 2.2) * 9.0);
    atomicStore(&S[i], CLINGING | (at << 16u));
    return;
  }
  atomicStore(&S[i], FREE | (calm << 8u));
}`

/** Most grains lie under others. Only the ones with a chance of being seen are drawn. */
export const choose = /* wgsl */ `${common}
@group(0) @binding(0) var<storage, read> P: array<vec4f>;
@group(0) @binding(1) var<storage, read> S: array<u32>;
@group(0) @binding(2) var<storage, read> bed: array<vec2f>;
@group(0) @binding(3) var<storage, read> stats: array<i32>;
@group(0) @binding(4) var<storage, read_write> list: array<vec2u>;
@group(0) @binding(5) var<storage, read_write> draw: array<atomic<u32>, 5>;
@group(0) @binding(6) var<storage, read> V: array<vec4f>;
${bedFn}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let s = S[i] & 7u;
  if (s == PARKED) { return; }
  let p = P[i].xyz;
  var open = 1.0;
  if (s != CLINGING && s != RIDING && length(p.xz) < MOUTH * 1.03) {
    let b = bedAt(p.xz, 1.0);
    let c = vec2i(floor((p.xz + HALF) / CELL));
    var sum = 0.0; var least = 1.0;
    for (var z = -1; z <= 1; z++) { for (var x = -1; x <= 1; x++) {
      let k = clamp(c + vec2i(x, z), vec2i(0), vec2i(G - 1));
      let t = f32(stats[TOPS + u32(k.x + k.y * G)]) / TALL;
      sum += t; least = min(least, t);
    } }
    let mine = p.y - b.x;
    if (mine < least - D * 2.2) { return; }
    open = 1.0 - smoothstep(-0.9, 1.35, (sum / 9.0 - mine) / D);
  }
  // In a handful the only sign of being underneath is the number of neighbours.
  open *= 1.0 - 0.75 * smoothstep(3.0, 9.0, V[N + i].w % 100.0) * smoothstep(0.03, 0.06, p.y);
  let k = atomicAdd(&draw[1], 1u);
  list[k] = vec2u(i, bitcast<u32>(open));
}`

/** Where live grains have run thin, grains fixed to the bed show through instead of the bed. */
export const patch = /* wgsl */ `${common}
@group(0) @binding(0) var<storage, read> stats: array<i32>;
@group(0) @binding(1) var<storage, read_write> list: array<vec2u>;
@group(0) @binding(2) var<storage, read_write> draw: array<atomic<u32>, 5>;
${skinAt}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let at = skinAt(id.x);
  if (length(at) > mouthAt(at)) { return; }
  let c = vec2i(floor((at + HALF) / CELL));
  var n = 0; var tall = 0.0;
  for (var z = -1; z <= 1; z++) { for (var x = -1; x <= 1; x++) { let k = clamp(c + vec2i(x, z), vec2i(0), vec2i(G - 1)); n += stats[COLS + u32(k.x + k.y * G)]; tall += f32(stats[TOPS + u32(k.x + k.y * G)]) / TALL; } }
  if (n > 26 && tall > D * 9.0) { return; }
  let k = atomicAdd(&draw[1], 1u);
  list[k] = vec2u(N + id.x, bitcast<u32>(1.0 - 0.45 * smoothstep(4.0, 26.0, f32(n))));
}`

export const gatherDrawn = /* wgsl */ `${common}
@group(0) @binding(0) var<storage, read> P: array<vec4f>;
@group(0) @binding(1) var<storage, read> B: array<vec4f>;
@group(0) @binding(2) var<storage, read> O: array<vec4f>;
@group(0) @binding(3) var<storage, read> list: array<vec2u>;
@group(0) @binding(4) var<storage, read> bed: array<vec2f>;
@group(0) @binding(5) var<storage, read_write> toP: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> toB: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> toO: array<vec4f>;
@group(0) @binding(8) var<uniform> drawn: array<vec4u, 2>;
${bedFn}
${skinAt}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= drawn[0].y) { return; }
  let e = list[k];
  if (e.x < N) {
    toP[k] = vec4f(P[e.x].xyz, bitcast<f32>(e.y));
    toB[k] = vec4f(B[e.x].xyz, f32(e.x));
    toO[k] = O[e.x];
    return;
  }
  let i = e.x - N;
  let at = skinAt(i);
  let b = bedAt(at, 1.0);
  let y = b.x + (rnd(i * 5u) - 0.35) * D * 0.55;
  toP[k] = vec4f(at.x, y, at.y, bitcast<f32>(e.y));
  toB[k] = vec4f(at.x, y - b.w, at.y, f32(e.x));
  let a = rnd(i * 11u + 3u) * 3.14159;
  let yaw = vec4f(0.0, sin(a), 0.0, cos(a));
  let n = normalize(vec3f(-b.y, 1.0, -b.z));
  let lie = normalize(vec4f(n.z, 0.0, -n.x, 1.0 + n.y));
  let lean = (rnd(i * 17u) - 0.5) * 0.35;
  toO[k] = normalize(qmul(lie, qmul(yaw, vec4f(0.0, 0.0, sin(lean), cos(lean)))));
}`
