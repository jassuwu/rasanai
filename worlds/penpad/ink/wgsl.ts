// The physics of each pen meeting paper. One segment of a stroke is one quad; every kernel integrates exactly along
// its length, so neighbouring segments add up to one seamless line however they were cut.

export const COMMON = /* wgsl */ `
struct U { size: vec2f, perMm: f32, time: f32, dt: f32, live: f32, pad0: f32, pad1: f32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var lin: sampler;
@group(0) @binding(2) var tooth: texture_2d<f32>;

const TOOTH_MM: f32 = 60.0;

fn hash21(p: vec2f) -> f32 {
  var q = fract(p * vec2f(0.1031, 0.1130));
  q += dot(q, q.yx + 33.33);
  return fract((q.x + q.y) * q.x * 7.13 + q.y);
}
fn noise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p);
  let k = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2f(1, 0)), k.x), mix(hash21(i + vec2f(0, 1)), hash21(i + vec2f(1, 1)), k.x), k.y);
}
fn paperAt(mm: vec2f) -> vec4f { return textureSampleLevel(tooth, lin, mm / TOOTH_MM, 0.0); }
// smooth step whose copies cancel when one segment ends where the next begins
fn edge(x: f32) -> f32 { return tanh(1.18 * x); }
fn span(along: f32, len: f32, soft: f32) -> f32 { return 0.5 * (edge(along / soft) - edge((along - len) / soft)); }
`

const VERTEX = /* wgsl */ `
struct In {
  @location(0) ab: vec4f,      // from, to, millimetres
  @location(1) w: vec4f,       // half width from, to, flow from, to
  @location(2) s: vec4f,       // arc length at the start, seed, kind, pressure
  @location(3) c: vec4f,       // absorbance rgb, tilt (pencil) or speed
};
struct V {
  @builtin(position) pos: vec4f,
  @location(0) mm: vec2f,
  @location(1) q: vec2f,
  @location(2) @interpolate(flat) w: vec4f,
  @location(3) @interpolate(flat) s: vec4f,
  @location(4) @interpolate(flat) c: vec4f,
  @location(5) @interpolate(flat) len: f32,
  @location(6) @interpolate(flat) dir: vec2f,
};
@vertex fn vs(i: In, @builtin(vertex_index) n: u32) -> V {
  let d = i.ab.zw - i.ab.xy;
  let len = length(d);
  let dir = select(vec2f(1, 0), d / max(len, 1e-6), len > 1e-5);
  let side = vec2f(-dir.y, dir.x);
  let corner = vec2f(f32(n & 1u), f32(n >> 1u));
  let r = max(i.w.x, i.w.y);
  let pad = r * 1.35 + 0.22;
  let q = vec2f(mix(-pad, len + pad, corner.x), mix(-pad, pad, corner.y));
  let mm = i.ab.xy + dir * q.x + side * q.y;
  var o: V;
  let uv = mm * u.perMm / u.size;
  o.pos = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0, 1);
  o.mm = mm; o.q = q; o.w = i.w; o.s = i.s; o.c = i.c; o.len = len; o.dir = dir;
  return o;
}
`

/** Ink and graphite. Reads the dents so that a pencil can find them. */
export const DEPOSIT = COMMON + VERTEX + /* wgsl */ `
@group(0) @binding(3) var dents: texture_2d<f32>;

struct Out { @location(0) dye: vec4f, @location(1) film: vec4f };

@fragment fn fs(v: V) -> Out {
  let k = clamp(v.q.x / max(v.len, 1e-4), 0.0, 1.0);
  let r = mix(v.w.x, v.w.y, k);
  let dot0 = v.len < 1e-4;
  // a pen that stands still is a dot, handed over as a segment without length whose flow is an amount
  let flow = select(mix(v.w.z, v.w.w, k), 1.0, dot0);
  let gain = select(1.0, v.w.z, dot0);
  let arc = v.s.x + clamp(v.q.x, 0.0, v.len);
  let seed = v.s.y;
  let kind = i32(v.s.z + 0.5);
  let press = v.s.w;
  let paper = paperAt(v.mm);
  let h = paper.r;
  let fib = paper.g - 0.5;
  let x = v.q.y / r;
  let ax = abs(x);
  let on = span(v.q.x, v.len, clamp(r * 0.62, 0.09, 0.3));
  let rad = length(v.q) / r;
  var o: Out;
  o.dye = vec4f(0); o.film = vec4f(0);

  switch kind {
    case 0: { // ballpoint: paste rolled onto the high points, two dense rails, streaks from the ball
      let lat = 1.0 - smoothstep(0.7, 1.12, ax + fib * 0.22);
      let rail = 0.74 + 0.26 * smoothstep(0.1, 0.72, ax) * press;
      let contact = smoothstep(-0.1, 0.2, h - (0.52 - 0.62 * press));
      let n = noise(vec2f(arc * 0.55 + seed * 17.0, x * 0.9 + seed)) * 0.55 + noise(vec2f(arc * 2.3 + seed * 5.0, x * 2.2 + 9.0)) * 0.45;
      let gate = smoothstep(0.0, 0.2, flow * 1.22 - n);
      let streak = 0.72 + 0.28 * noise(vec2f(x * 4.0 + seed * 3.0, arc * 0.3));
      var amt = lat * rail * contact * gate * streak * on;
      if (dot0) { amt = 1.0 - smoothstep(0.5, 1.1, rad + fib * 0.3); }
      o.dye = vec4f(v.c.rgb * amt, 0);
      // paste, but fresh paste shines
      o.film = vec4f(amt * 0.62, 0, 0, 0);
    }
    case 1: { // black gel: a wet bead that fills everything and stands on the sheet
      let wob = ax + fib * 0.2;
      var amt = (1.0 - smoothstep(0.82, 1.1, wob)) * on;
      if (dot0) { amt = (1.0 - smoothstep(0.6, 1.08, rad + fib * 0.2)); }
      let dense = (0.82 + 0.18 * smoothstep(0.3, 0.9, ax)) * min(flow, 1.6);
      o.dye = vec4f(v.c.rgb * amt * dense, 0);
      o.film = vec4f(amt * flow * 0.9, amt * 0.16, 0, 0);
    }
    case 2: { // felt tip: thirsty paper, ragged edge
      let wob = ax + fib * 0.42 + (noise(v.mm * 2.6 + seed) - 0.5) * 0.12;
      var amt = (1.0 - smoothstep(0.74, 1.1, wob)) * on;
      if (dot0) { amt = 1.0 - smoothstep(0.55, 1.1, rad + fib * 0.4); }
      let dry = smoothstep(-0.12, 0.25, h - (0.36 - flow * 0.62) + (noise(vec2f(x * 5.0 + seed, arc * 0.12)) - 0.5) * 0.45);
      let dense = 0.66 + 0.2 * smoothstep(0.55, 0.95, ax);
      o.dye = vec4f(v.c.rgb * amt * dry * dense * (0.75 + 0.25 * flow), 0);
      o.film = vec4f(amt * 0.5 * flow, amt * dry * flow, 0, 0);
    }
    case 3: { // highlighter: a wide wet chisel, streaked lengthwise
      let wob = ax + fib * 0.05;
      var amt = (1.0 - smoothstep(0.93, 1.03, wob)) * on;
      if (dot0) { amt = 1.0 - smoothstep(0.8, 1.05, rad); }
      let lanes = 0.8 + 0.2 * noise(vec2f(x * 9.0 + seed * 7.0, arc * 0.05)) + 0.22 * smoothstep(0.8, 0.97, ax);
      let grain = 0.86 + 0.28 * (h - 0.5);
      let a = amt * lanes * grain * flow;
      o.dye = vec4f(v.c.rgb * a, 0);
      o.film = vec4f(a * 0.62, a * 0.35, 0, a);
    }
    case 4: { // fountain pen: a run of thin ink that gathers at the edges and where the nib rests
      let wob = ax + fib * 0.24;
      var amt = (1.0 - smoothstep(0.78, 1.12, wob)) * on;
      if (dot0) { amt = 1.0 - smoothstep(0.45, 1.1, rad + fib * 0.25); }
      let rim = 0.76 + 0.42 * smoothstep(0.45, 0.92, ax);
      o.dye = vec4f(v.c.rgb * amt * rim * (0.45 + 0.6 * flow), 0);
      o.film = vec4f(amt * 0.75 * flow, amt * 0.4 * flow, 0, 0);
    }
    case 5: { // pencil: only the peaks of the paper take graphite, and a groove takes none
      let tilt = v.c.a;
      let d = 1.0 - exp(-2.2 * textureSampleLevel(dents, lin, v.mm * u.perMm / u.size, 0.0).r);
      let lat = mix(1.0 - smoothstep(0.55, 1.15, ax + fib * 0.35), pow(max(0.0, 1.0 - x * x), 0.7), tilt);
      let need = mix(0.6 - 0.5 * press, 0.44 - 0.2 * press, tilt);
      let touch0 = 0.5 + (h - 0.5) * mix(0.8, 0.52, tilt) + (paper.b - 0.5) * mix(0.35, 0.62, tilt) - d * mix(0.35, 1.45, tilt);
      var amt = lat * smoothstep(-0.12, 0.26, touch0 - need) * on;
      if (dot0) { amt = (1.0 - smoothstep(0.4, 1.0, rad)) * 0.4; }
      let grit = 0.75 + 0.5 * noise(vec2f(x * 7.0, arc * 0.5 + seed));
      o.dye = vec4f(0, 0, 0, amt * grit * mix(0.66, 0.42, tilt) * (0.5 + 0.7 * press) * flow);
    }
    default: { // silver gel: flakes in a clear bead
      let wob = ax + fib * 0.16;
      var amt = (1.0 - smoothstep(0.84, 1.1, wob)) * on;
      if (dot0) { amt = 1.0 - smoothstep(0.6, 1.05, rad + fib * 0.2); }
      let flakes = 0.62 + 0.55 * hash21(floor(v.mm * 7.0) + 3.0);
      o.film = vec4f(amt * flow * 0.8, amt * 0.05, amt * flow * flakes, 0);
      o.dye = vec4f(v.c.rgb * amt * 0.5, 0);
    }
  }
  o.dye *= gain;
  o.film *= gain;
  return o;
}
`

/** What the point does to the paper itself: a groove, and the ridge that gel leaves standing. */
export const DENT = COMMON + VERTEX + /* wgsl */ `
@fragment fn fs(v: V) -> @location(0) vec2f {
  let k = clamp(v.q.x / max(v.len, 1e-4), 0.0, 1.0);
  let r = mix(v.w.x, v.w.y, k);
  let kind = i32(v.s.z + 0.5);
  let on = span(v.q.x, v.len, max(r * 0.8, 0.1));
  // dents travel through the pad in c.a: how much of the pressure is left, and how blurred it is
  let s = max(r * 0.8, 0.12) * v.c.g;
  let g = exp(-0.5 * (v.q.y * v.q.y) / (s * s));
  var a = g * on;
  if (v.len < 1e-4) { a = exp(-0.5 * dot(v.q, v.q) / (s * s)); }
  let gel = select(0.0, 1.0, kind == 1 || kind == 6);
  let body = (1.0 - smoothstep(0.6, 1.1, abs(v.q.y) / r)) * on * gel * mix(v.w.z, v.w.w, k) * v.c.b;
  return vec2f(a * v.c.r, body);
}
`

/** A wet, blunt tip pushes whatever is still wet along with it. Reads a copy of the page from a moment ago. */
export const SMEAR = COMMON + VERTEX + /* wgsl */ `
@group(0) @binding(3) var dye0: texture_2d<f32>;
@group(0) @binding(4) var film0: texture_2d<f32>;
struct Out { @location(0) dye: vec4f, @location(1) film: vec4f };
@fragment fn fs(v: V) -> Out {
  let at = v.mm * u.perMm / u.size;
  let here = textureSampleLevel(dye0, lin, at, 0.0);
  let hereF = textureSampleLevel(film0, lin, at, 0.0);
  let r = max(v.w.x, v.w.y);
  let ax = abs(v.q.y) / r;
  // quick strokes come as a row of long pieces, and those only touch: one that faded in would wipe out the last one's end
  let quick = v.len > 0.7;
  if (quick && (v.q.x < -0.12 || v.q.x > v.len + 0.12)) { discard; }
  let ends = select(smoothstep(-r * 0.5, 0.0, v.q.x) * (1.0 - smoothstep(v.len, v.len + 0.3, v.q.x)), 1.0, quick);
  let inside = (1.0 - smoothstep(0.86, 1.0, ax)) * ends;
  let lane = 0.7 + 0.42 * noise(vec2f(v.q.y * 3.2 + v.s.y * 11.0, (v.s.x + v.q.x) * 0.04));
  // what lay in the last few millimetres comes along, thinner the further it has been carried
  var up = vec4f(0);
  var most = vec4f(0);
  var upF = vec4f(0);
  // near ones close together, far ones further apart: a fast stroke is one long piece and has to look all the way back
  let gone = v.s.x + v.q.x;
  let shift = 0.86 + 0.28 * hash21(vec2f(floor(v.q.y * 9.0), v.s.y * 91.0));
  for (var i = 0; i < 12; i++) {
    let far = 0.18 * pow(1.42, f32(i)) * shift;
    let gap = far * 0.95;
    let src = (v.mm - v.dir * far) * u.perMm / u.size;
    let d = textureSampleLevel(dye0, lin, src, 0.0);
    let w = textureSampleLevel(film0, lin, src, 0.0);
    // dry ink hardly gives, graphite a little
    // and whatever this stroke has already crossed has just been wetted by it, even within the same frame
    let crossed = select(0.0, 1.0 - smoothstep(gone - 0.3, gone, far), quick);
    let loose = max(max(smoothstep(0.015, 0.26, w.r), 0.02), crossed);
    let part = vec4f(d.rgb * loose, d.a * max(loose, 0.12)) * exp(-far * 0.42);
    up += part * min(gap, 1.2);
    most = max(most, part);
    upF += w * loose * exp(-far * 0.5) * gap * 0.33;
  }
  up = min(up, most);
  let m = clamp(inside * lane * (0.72 + 0.28 * v.s.w), 0.0, 1.0);
  let mine = smoothstep(0.015, 0.3, hereF.r);
  var o: Out;
  o.dye = max(here * (1.0 - m * 0.4 * mine), up * m);
  o.film = vec4f(max(hereF.rgb, upF.rgb * m), hereF.a);
  return o;
}
`

const FULL = /* wgsl */ `
struct T { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@location(0) tile: vec4f, @builtin(vertex_index) n: u32) -> T {
  let c = vec2f(f32(n & 1u), f32(n >> 1u));
  let uv = mix(tile.xy, tile.zw, c);
  var o: T;
  o.pos = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0, 1);
  o.uv = uv;
  return o;
}
`

/** Drying and bleeding. Water carries dye along fibres while it lasts. */
export const DEVELOP = COMMON + FULL + /* wgsl */ `
@group(0) @binding(3) var dye0: texture_2d<f32>;
@group(0) @binding(4) var film0: texture_2d<f32>;
struct Out { @location(0) dye: vec4f, @location(1) film: vec4f };
@fragment fn fs(v: T) -> Out {
  let p = vec2i(v.pos.xy);
  let top = vec2i(textureDimensions(dye0)) - 1;
  let d = textureLoad(dye0, p, 0);
  let f = textureLoad(film0, p, 0);
  let mm = v.pos.xy / u.perMm;
  let fibre = paperAt(mm).g;
  var dd = vec3f(0);
  var df = vec3f(0);
  let steps = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
  for (var i = 0; i < 4; i++) {
    let q = clamp(p + steps[i], vec2i(0), top);
    let nd = textureLoad(dye0, q, 0);
    let nf = textureLoad(film0, q, 0);
    let open = smoothstep(0.34, 0.74, 0.5 * (fibre + paperAt(vec2f(q) / u.perMm + 0.03).g));
    let soak = max(f.g, nf.g);
    let g = clamp(soak * 1.5 - 0.12, 0.0, 1.0) * open;
    dd += (nd.rgb - d.rgb) * g;
    df += vec3f((nf.r - f.r) * smoothstep(0.02, 0.4, min(f.r, nf.r)) * 0.55, (nf.g - f.g) * open, (nf.a - f.a) * g * 0.6);
  }
  let k = min(u.dt * 13.0, 0.23);
  var o: Out;
  o.dye = vec4f(d.rgb + dd * k, d.a);
  // what stands on top flashes off in about a second and takes the shine with it. what is left is dull, and still
  // smears: evaporation takes a constant bite out of that
  let bead = f.r + df.x * k;
  let over = max(0.0, bead - 0.3) * exp(-u.dt * 1.7);
  let film = max(0.0, (min(bead, 0.3) + over) * exp(-u.dt * 0.1) - u.dt * 0.03);
  let soak = max(0.0, (f.g + df.y * k) * exp(-u.dt * 0.75) - u.dt * 0.03);
  o.film = vec4f(film, soak, f.b, f.a + df.z * k);
  return o;
}
`

export const MIP = COMMON + FULL + /* wgsl */ `
@group(0) @binding(3) var a0: texture_2d<f32>;
@group(0) @binding(4) var b0: texture_2d<f32>;
@group(0) @binding(5) var c0: texture_2d<f32>;
struct Out { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec2f };
@fragment fn fs(v: T) -> Out {
  var o: Out;
  o.a = textureSampleLevel(a0, lin, v.uv, 0.0);
  o.b = textureSampleLevel(b0, lin, v.uv, 0.0);
  o.c = textureSampleLevel(c0, lin, v.uv, 0.0).rg;
  return o;
}
`

/** The colour of a page, shared by the living sheet and by the flat pictures of torn ones. */
export const LOOK = /* wgsl */ `
fn inkColour(paper: vec3f, dye: vec4f, film: vec4f) -> vec3f {
  let t = max(max(dye.r, dye.g), max(dye.b, 1e-4));
  // a page can only get so dark: past a few passes ink sits on ink
  let a = dye.rgb * 1.8 * (4.6 * (1.0 - exp(-t / 4.6)) / t);
  var c = paper * exp(-a);
  let fl = 1.0 - exp(-1.6 * film.a);
  // fluorescence gives back more than it took, in the ink's own colour
  let hue = exp(-dye.rgb * vec3f(1.0, 1.0, 1.6));
  c += fl * hue * vec3f(0.3, 0.34, 0.03) * paper;
  let g = 1.0 - exp(-1.9 * dye.a);
  c = mix(c, vec3f(0.062, 0.066, 0.076), g * 0.94);
  let s = 1.0 - exp(-2.4 * film.b);
  c = mix(c, vec3f(0.56, 0.58, 0.61), s * 0.95);
  return c;
}
`

export const FLAT = COMMON + FULL + LOOK + /* wgsl */ `
@group(0) @binding(3) var a0: texture_2d<f32>;
@group(0) @binding(4) var b0: texture_2d<f32>;
@group(0) @binding(5) var c0: texture_2d<f32>;
@fragment fn fs(v: T) -> @location(0) vec4f {
  let lod = u.pad0;
  let d = textureSampleLevel(a0, lin, v.uv, lod);
  let f = textureSampleLevel(b0, lin, v.uv, lod);
  let p = textureSampleLevel(c0, lin, v.uv, lod);
  let c = inkColour(vec3f(1.0), d, f);
  return vec4f(sqrt(c), 1.0 - exp(-p.r));
}
`
