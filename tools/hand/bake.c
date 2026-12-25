// Bakes skin: micro height (ridges, lattice, follicles), relief (creases, folds, veins), pigment, blood, oil.
// clang -O3 -mcpu=native -o bake bake.c && ./bake bake.in out-dir [size]
#include "bake.h"
#define PI 3.14159265f
static int R; static float K; // texture size, and texels per 2048-space pixel (all traced lines are in 2048 space)
static texel *T; static int TR;
static float *micro, *relief, *ridgeMask, *scar; // metres
static float *mel, *blood, *vein, *oil, *goose;
#define MM (0.193e-3f) // metres per 2048-space pixel on the hand islands

static texel fetch(int x, int y) { // texel attributes are kept at half size and interpolated
  if (TR == R) return T[(size_t)y * R + x];
  float s = (float)TR / R, u = (x + .5f) * s - .5f, v = (y + .5f) * s - .5f; int X = floorf(u), Y = floorf(v); float a = u - X, b = v - Y;
  X = X < 0 ? 0 : X > TR - 2 ? TR - 2 : X; Y = Y < 0 ? 0 : Y > TR - 2 ? TR - 2 : Y;
  texel *q[4] = {T + (size_t)Y * TR + X, T + (size_t)Y * TR + X + 1, T + (size_t)(Y + 1) * TR + X, T + (size_t)(Y + 1) * TR + X + 1}, o = *q[(b > .5f) * 2 + (a > .5f)];
  if (o.isl < 0) return o;
  float w[4] = {(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b}, W = 0; int8_t isl = o.isl; memset(&o, 0, sizeof o); o.isl = isl;
  for (int k = 0; k < 4; k++) if (q[k]->isl == isl) { W += w[k]; o.p = add(o.p, mul(q[k]->p, w[k])); o.n = add(o.n, mul(q[k]->n, w[k])); o.fine += q[k]->fine * w[k]; o.mid += q[k]->mid * w[k]; o.broad += q[k]->broad * w[k]; }
  o.p = mul(o.p, 1 / W); o.n = norm(o.n); o.fine /= W; o.mid /= W; o.broad /= W; return o;
}

/** where a point sits on the hand: which finger, along which bone, and its normal seen from that bone */
typedef struct { int f, k; float d, t; v3 l, n; float tip; } place;
static inline float *J(int f, int k) { return FR[f][k]; }
static inline int last(int f) { return f ? 4 : 3; }
static place locate(v3 p, v3 n) {
  place o = {-1, 0, 9}; float W = 0; v3 N = V(0, 0, 0); float dist[5][4];
  for (int f = 0; f < 5; f++) for (int k = 0; k < last(f); k++) {
    v3 a = V(J(f, k)[0], J(f, k)[1], J(f, k)[2]), b = V(J(f, k + 1)[0], J(f, k + 1)[1], J(f, k + 1)[2]), d = sub(b, a);
    float t = clampf(dot(sub(p, a), d) / dot(d, d), 0, 1), e = len(sub(p, add(a, mul(d, t)))); dist[f][k] = e;
    if (e < o.d) { o.d = e; o.f = f; o.k = k; o.t = t; }
  }
  for (int f = 0; f < 5; f++) for (int k = 0; k < last(f); k++) {
    float w = expf(-(dist[f][k] - o.d) / .0025f); if (w < .01f) continue;
    v3 l = (k == 0 && f) ? n : qunrot(J(f, k) + 3, n); N = add(N, mul(l, w)); W += w;
  }
  o.n = norm(N); o.l = qunrot(J(o.f, o.k) + 3, sub(p, V(J(o.f, o.k)[0], J(o.f, o.k)[1], J(o.f, o.k)[2])));
  o.tip = p.z > 0.02f ? 9 : len(sub(p, V(J(o.f, last(o.f))[0], J(o.f, last(o.f))[1], J(o.f, last(o.f))[2])));
  return o;
}

// --- traced lines, palm island, pixels of the 2048 atlas (x already offset to the island)
typedef struct { int n; float pt[14][2]; float width, depth, red; } line;
#define PX 1024
static line PALM[] = {
  {8, {{198,690},{270,657},{340,629},{400,601},{450,576},{497,546},{522,512},{530,480}}, 3.4f, .34e-3f, 1}, // heart
  {8, {{700,596},{620,605},{560,615},{500,630},{430,652},{360,684},{305,722},{258,772}}, 3.2f, .32e-3f, 1}, // head
  {11, {{712,618},{655,622},{598,638},{548,667},{510,711},{485,765},{467,825},{460,885},{472,945},{503,993},{540,1030}}, 3.8f, .40e-3f, 1}, // life
  {5, {{446,655},{432,740},{416,830},{402,910},{398,980}}, 2.4f, .13e-3f, .6f}, // fate
  {4, {{505,650},{492,720},{478,775},{470,810}}, 2.2f, .12e-3f, .5f},
  {4, {{640,648},{672,672},{712,700},{758,708}}, 2.6f, .2e-3f, .6f}, {4, {{612,735},{650,775},{690,820},{722,868}}, 2.4f, .16e-3f, .5f},
  {4, {{520,740},{575,745},{630,752},{690,775}}, 2.0f, .09e-3f, .4f}, {4, {{500,820},{560,812},{620,818},{690,846}}, 1.9f, .08e-3f, .3f},
  {4, {{350,690},{330,770},{300,850},{262,905}}, 2.0f, .08e-3f, .3f}, {4, {{212,760},{262,745},{318,735},{360,722}}, 1.9f, .08e-3f, .3f},
  // finger flexion creases: base, middle (double), last
  {3, {{172,616},{220,566},{262,512}}, 3.0f, .30e-3f, 1}, {3, {{128,534},{158,499},{184,458}}, 2.8f, .28e-3f, 1}, {3, {{119,523},{148,489},{172,452}}, 2.0f, .14e-3f, .6f}, {3, {{78,457},{107,430},{132,402}}, 2.6f, .24e-3f, 1},
  {3, {{304,464},{346,449},{392,430}}, 3.0f, .30e-3f, 1}, {3, {{300,448},{342,434},{386,416}}, 2.0f, .14e-3f, .5f}, {3, {{266,363},{312,346},{356,322}}, 2.9f, .30e-3f, 1}, {3, {{262,349},{308,332},{350,310}}, 2.1f, .16e-3f, .6f}, {3, {{236,252},{275,240},{312,226}}, 2.6f, .25e-3f, 1},
  {3, {{440,415},{500,418},{566,413}}, 3.0f, .30e-3f, 1}, {3, {{440,400},{500,403},{564,398}}, 2.0f, .14e-3f, .5f}, {3, {{446,277},{503,282},{566,285}}, 2.9f, .30e-3f, 1}, {3, {{448,263},{505,267},{565,270}}, 2.1f, .16e-3f, .6f}, {3, {{466,162},{515,164},{566,160}}, 2.6f, .25e-3f, 1},
  {3, {{600,430},{650,468},{708,520}}, 3.0f, .30e-3f, 1}, {3, {{612,420},{660,456},{714,504}}, 2.0f, .14e-3f, .5f}, {3, {{660,335},{705,366},{757,407}}, 2.9f, .30e-3f, 1}, {3, {{669,323},{713,352},{764,392}}, 2.1f, .16e-3f, .6f}, {3, {{728,258},{762,280},{800,310}}, 2.6f, .25e-3f, 1},
  {3, {{822,884},{834,838},{858,780}}, 2.9f, .30e-3f, 1}, {3, {{808,880},{820,834},{842,776}}, 2.0f, .14e-3f, .5f}, {3, {{728,884},{748,836},{772,770}}, 2.8f, .24e-3f, .8f},
};
static line VEINS[] = { // back island
  {7, {{398,468},{452,556},{512,650},{548,748},{572,850},{602,950},{650,1050}}, 9, .30e-3f, 1}, {7, {{572,424},{592,520},{612,630},{644,732},{700,828},{742,925},{764,1012}}, 10, .34e-3f, 1},
  {6, {{738,470},{704,556},{692,655},{722,756},{772,858},{806,985}}, 9.5f, .32e-3f, 1}, {4, {{692,655},{655,668},{628,690},{618,650}}, 7, .22e-3f, .8f}, {5, {{352,862},{420,905},{470,955},{505,1010},{560,1070}}, 9, .26e-3f, .9f},
  {4, {{548,748},{500,720},{440,735},{385,760}}, 7, .18e-3f, .7f}, {4, {{644,732},{668,790},{660,860},{640,940}}, 7, .2e-3f, .7f}, {4, {{806,985},{772,930},{742,925},{735,900}}, 6, .14e-3f, .6f},
};

static void spline(const line *l, float s, float *x, float *y) {
  float f = s * (l->n - 1); int i = f; if (i > l->n - 2) i = l->n - 2; float t = f - i;
  const float *a = l->pt[i ? i - 1 : 0], *b = l->pt[i], *c = l->pt[i + 1], *d = l->pt[i + 2 < l->n ? i + 2 : l->n - 1];
  float o[2]; for (int k = 0; k < 2; k++) o[k] = .5f * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
  *x = o[0]; *y = o[1];
}
/** draw a soft groove (or bump, depth < 0) along a curve; deepest wins so crossings do not dig holes */
static void groove(float *dst, const line *l, float ox, float wob, uint32_t seed, float sharp, float grain, float *red) {
  float L = 0, px, py; spline(l, 0, &px, &py); for (int i = 1; i <= 64; i++) { float x, y; spline(l, i / 64.f, &x, &y); L += hypotf(x - px, y - py); px = x; py = y; }
  int n = L * K * 2; float rad = l->width * 3.2f * K; float s0 = h01(seed * 7919u) * 90;
  // distance transform along the stroke: write max per stroke in a small tile, then combine
  for (int i = 0; i <= n; i++) {
    float s = (float)i / n, x, y; spline(l, s, &x, &y); v3 q = V(x * grain * .9f, y * grain * .9f, s0); x += (vnoise(q) * 2.2f + vnoise(mul(q, 3.7f)) * .8f) * wob; y += (vnoise(add(q, V(50, 0, 0))) * 2.2f + vnoise(add(mul(q, 3.7f), V(0, 50, 0))) * .8f) * wob;
    float e = smooth(0, .16f, s) * smooth(1, .84f, s), dep = l->depth * e * (.78f + .4f * vnoise(V(s * L * grain, s0, 3))), w = l->width * K * (.55f + .45f * e);
    float cx = (x + ox) * K, cy = y * K; int X0 = cx - rad, X1 = cx + rad, Y0 = cy - rad, Y1 = cy + rad;
    for (int Y = Y0; Y <= Y1; Y++) for (int X = X0; X <= X1; X++) {
      if (X < 0 || Y < 0 || X >= R || Y >= R) continue; float d = hypotf(X - cx, Y - cy) / w; if (d > 3.2f) continue;
      float g = dep * (sharp * expf(-powf(d * 1.5f, 1.35f)) + (1 - sharp) * expf(-d * d * .55f)); size_t at = (size_t)Y * R + X;
      if (dst[at] < g) dst[at] = g; if (red) { float r = l->red * e * expf(-d * d * .5f); if (red[at] < r) red[at] = r; }
    }
  }
}

// --- friction ridges
static uint8_t *ang; static float *rA, *rB; static float KERN[64][19][19]; static int KR;
typedef struct { float x, y, a; } flow; // image angle of the ridge line, degrees, y down
static flow FLOW[] = {
  {240,560,-42},{330,500,-18},{420,480,0},{500,480,2},{590,480,14},{660,540,38},{250,650,-26},{350,600,-26},{450,540,-28},{540,520,-8},{620,560,4},{690,590,-4},
  {300,690,-28},{420,640,-24},{520,600,-14},{600,590,-6},{230,740,-18},{230,850,-22},{240,960,-34},{250,1050,-46},{310,800,-34},{320,920,-46},{340,1030,-58},{400,760,-52},{400,880,-66},{430,980,-78},
  {470,700,-58},{450,820,-82},{470,930,80},{520,1030,58},{520,860,-82},{520,760,-50},{580,700,-28},{650,660,-8},{590,840,-72},{560,960,66},{640,900,82},{620,770,-42},{690,730,-8},{690,860,-84},{730,880,80},
};
static float ridgeAngle(float x, float y, v3 p, place pl) { // x,y in island pixels
  float c = 0, s = 0, W = 0;
  for (unsigned i = 0; i < sizeof FLOW / sizeof *FLOW; i++) { float d = hypotf(x - FLOW[i].x, y - FLOW[i].y), w = expf(-d * d / (2 * 48 * 48)) + 1e-9f, a = FLOW[i].a * PI / 90; c += w * cosf(a); s += w * sinf(a); W += w; }
  float palm = atan2f(s, c) / 2;
  // pixel positions of the joints along this finger, traced once from the atlas
  static const float jp[5][5][2] = {{{424,902},{692,874},{824,832},{985,850}},{{482,958},{621,572},{698,379},{759,277},{813,173}},{{445,946},{490,528},{504,305},{518,165},{519,35}},{{409,943},{361,560},{319,373},{272,245},{227,123}},{{388,941},{284,629},{181,504},{117,438},{40,345}}};
  if (pl.k == 0) return palm;
  int k = pl.k, f = pl.f, e = last(f) - 1; const float *a = jp[f][k], *b = jp[f][k + 1]; float ax = b[0] - a[0], ay = b[1] - a[1], L = hypotf(ax, ay); ax /= L; ay /= L;
  float across = atan2f(ay, ax) + PI / 2, u = (x - a[0]) * -ay + (y - a[1]) * ax, v = (x - a[0]) * ax + (y - a[1]) * ay; u *= MM * 1e3f; v *= MM * 1e3f; // mm
  float bend = 0;
  if (k == e) { // fingertip pattern, zero-pole model; v up the finger
    float w = f ? 1 : 1.25f, cy = (f ? 11.5f : 15.5f), th = 0; int whorl = f == 0 || f == 3; float side = f == 1 ? 1 : -1;
    float U = u / w, Y = (v - cy) / w;
    #define ARG(cx, cy_) atan2f(Y - (cy_), U - (cx))
    if (whorl) th = .5f * (ARG(0, 1.5f) + ARG(.3f, -1.1f) - ARG(-5.6f, -5.6f) - ARG(5.8f, -5.2f)); else th = .5f * (ARG(.4f * side, .6f) - ARG(5.4f * side, -5.8f));
    bend = -th * (1 - smooth(1.5f, -1.0f, v - 1.5f)); // the last crease flattens everything out
    if (v < 3) bend = lerp(0, -th, smooth(.5f, 4.5f, v)) ;
  } else bend = .10f * sinf(v * .5f + f) - u * .018f;
  float r = across + bend; if (k > 1) return r;
  // blend into the palm across the base crease
  float t = smooth(.18f, .5f, pl.t), cc = lerp(cosf(2 * palm), cosf(2 * r), t), ss = lerp(sinf(2 * palm), sinf(2 * r), t); return atan2f(ss, cc) / 2;
}
static void angRow(int y, void *c) { (void)c; for (int x = R / 2; x < R; x++) { size_t i = (size_t)y * R + x; ridgeMask[i] = 0; texel t = fetch(x, y); if (t.isl != 1) continue; place pl = locate(t.p, t.n);
  float m = smooth(.12f, -.3f, pl.n.y); if (pl.k == 0) m *= smooth(-.004f, -.016f, t.p.z); ridgeMask[i] = m; if (m <= 0) { ridgeMask[i] = 1e-6f; }
  float a = ridgeAngle(x / K - PX, y / K, t.p, pl) / PI; a -= floorf(a); ang[i] = (int)(a * 64) & 63; } }
static void gaborRow(int y, void *c) { (void)c; if (y < KR || y >= R - KR) return; for (int x = R / 2 + KR; x < R - KR; x++) { size_t i = (size_t)y * R + x; if (ridgeMask[i] <= 0) { rB[i] = 0; continue; }
  float s = 0; float (*k)[19] = KERN[ang[i]]; for (int v = -KR; v <= KR; v++) { const float *q = rA + i + (size_t)0 + (long)v * R - KR, *w = k[v + KR]; float a = 0; for (int u = 0; u < 2 * KR + 1; u++) a += q[u] * w[u]; s += a; } rB[i] = tanhf(s * 2.6f); } }
static void ridges(void) {
  float period = .53e-3f / (MM / K); // texels
  KR = R >= 4096 ? 8 : 5; rA = calloc((size_t)R * R, 4); rB = calloc((size_t)R * R, 4); ang = calloc((size_t)R * R, 1);
  for (int a = 0; a < 64; a++) { float th = (a + .5f) / 64 * PI, nx = -sinf(th), ny = cosf(th), S = 0, A = 0, G = 0; float sg = period * .62f;
    for (int v = -KR; v <= KR; v++) for (int u = -KR; u <= KR; u++) { float d = u * nx + v * ny, l = u * ny - v * nx, g = expf(-(d * d / (2 * sg * sg) + l * l / (2 * sg * sg * 1.5f))); KERN[a][v + KR][u + KR] = g * cosf(2 * PI * d / period); S += KERN[a][v + KR][u + KR]; G += g; }
    for (int v = 0; v <= 2 * KR; v++) for (int u = 0; u <= 2 * KR; u++) { float g; { float U = u - KR, W = v - KR, d = U * nx + W * ny, l = U * ny - W * nx; g = expf(-(d * d / (2 * sg * sg) + l * l / (2 * sg * sg * 1.5f))); } KERN[a][v][u] -= S / G * g; A += fabsf(KERN[a][v][u]); }
    for (int v = 0; v <= 2 * KR; v++) for (int u = 0; u <= 2 * KR; u++) KERN[a][v][u] *= 1.7f / A; }
  rows(R, angRow, 0);
  for (size_t i = 0; i < (size_t)R * R; i++) if (ridgeMask[i] > 0) rA[i] = h01(hash3(i % R, i / R, 5)) * 2 - 1;
  for (int it = 0; it < 7; it++) { rows(R, gaborRow, 0); float *t = rA; rA = rB; rB = t; }
}

/** transverse folds over a hinge on the back of a finger; z along the bone from the joint, x across, in mm */
static float folds(float z, float x, float reach, float step, int n, float seed) {
  float w = vnoise(V(x * .22f, z * .16f, seed)) * 1.1f + vnoise(V(x * .6f, z * .5f, seed + 9)) * .35f, s = 0;
  float arc = z * (1 - .012f * x * x) + w; // ends of the folds close in around the joint like an eye
  for (int i = -n; i <= n; i++) { float at = i * step + (h01(hash3(i + 40, seed * 13, 3)) - .5f) * step * .55f, d = fabsf(arc - at), dep = .55f + .45f * h01(hash3(i + 9, seed * 7, 1)); float g = dep * expf(-powf(d / .30f, 1.25f)); if (g > s) s = g; }
  return s * gauss(z / reach) * smooth(8.5f, 3.f, fabsf(x));
}

static void skinRow(int y, void *ctx) {
  (void)ctx;
  for (int x = 0; x < R; x++) {
    size_t i = (size_t)y * R + x; texel t = fetch(x, y); if (t.isl < 0) continue;
    place pl = locate(t.p, t.n); v3 p = mul(t.p, 1000); // mm
    int arm = t.p.z > .0f; float aw = smooth(-.016f, .022f, t.p.z + .006f * vnoise(mul(p, .09f)));
    float pal = smooth(.28f, -.30f, pl.n.y); // 1 on ridged skin side
    float palmar = pal * smooth(.006f, -.014f, t.p.z), dorsal = 1 - pal; if (t.isl == 2 || t.isl == 3) dorsal = 1;
    // --- lattice of fine lines
    v3 q = p; float zs = 1.0f;
    if (pl.k > 0 && !arm) { q = V(pl.l.x * 1000, pl.l.y * 1000, pl.l.z * 1000); q = add(q, V(pl.f * 37.f, 0, pl.k * 3.1f)); zs = 1.5f; } else zs = arm ? 1.25f : 1.35f;
    v3 w = V(vnoise(mul(p, .55f)), vnoise(add(mul(p, .55f), V(31, 0, 0))), vnoise(add(mul(p, .55f), V(0, 57, 0)))); q = add(q, mul(w, .5f)); q.z *= zs;
    float f1, f2; uint32_t id; float cell = arm ? 1.05f : .92f;
    worley(mul(q, 1 / cell), .95f, &f1, &f2, &id); float e1 = f2 - f1, pillow = f1; float tone = h01(id) - .5f;
    worley(add(mul(q, 1 / (cell * .46f)), V(7, 3, 1)), 1, &f1, &f2, &id); float e2 = f2 - f1;
    float net = expf(-powf(e1 / .13f, 1.2f)), net2 = expf(-powf(e2 / .16f, 1.2f));
    // --- knuckles: folds, and coarser lattice around them
    float kn = 0, fold = 0, foldc = 0; 
    for (int k = 1; k < last(pl.f) && !arm; k++) {
      v3 l = qunrot(J(pl.f, k) + 3, sub(t.p, V(J(pl.f, k)[0], J(pl.f, k)[1], J(pl.f, k)[2]))); l = mul(l, 1000);
      int mcp = k == 1, dip = k == last(pl.f) - 1, th = pl.f == 0; float up = smooth(-.05f, .55f, pl.n.y);
      if (mcp) { float g = gauss(l.z / 9) * gauss(l.x / 8) * up; kn = fmaxf(kn, g * .9f); if (th) fold = fmaxf(fold, .5f * folds(l.z, l.x, 5, 1.7f, 4, 70) * up); else fold = fmaxf(fold, .28f * folds(l.z + 1, l.x, 6.5f, 1.35f, 6, 60 + pl.f) * up); }
      else { float off = dip && !th ? 1.2f : 0.6f, rch = dip && !th ? 3.0f : 5.4f, g = gauss((l.z - off) / (rch * 1.15f)) * up; kn = fmaxf(kn, g); fold = fmaxf(fold, (dip && !th ? .62f : 1.f) * folds(l.z - off, l.x, rch, dip && !th ? 1.15f : 1.5f, 6, pl.f * 7 + k) * up); }
    }
    foldc = fold;
    // --- follicles
    float hairy = arm ? (smooth(-.75f, .1f, t.n.y) * .9f + .1f) : (pl.k == 0 ? smooth(.2f, .7f, pl.n.y) * .7f : pl.k == 1 && pl.f ? smooth(.45f, .85f, pl.n.y) * gauss((pl.t - .5f) / .3f) * .8f : 0);
    float g1, g2; uint32_t gid; worley(mul(p, 1 / 2.1f), .9f, &g1, &g2, &gid); g1 *= 2.1f; g2 *= 2.1f; float fol = h01(gid) < .35f + .65f * hairy ? 1 : 0;
    goose[i] = fol * expf(-powf(g1 / .52f, 2)) * dorsal * (.35f + .65f * hairy) + 0.0f;
    float pit = fol * expf(-powf(g1 / .11f, 2)) * dorsal;
    // --- heights
    float dl = dorsal * (1 - .85f * smooth(0, .4f, ridgeMask[i])), big = 1 + 1.1f * kn;
    float side = pl.k > 0 ? smooth(.75f, .1f, fabsf(pl.n.y)) : 0; big *= 1 - .45f * side; if (arm) big *= .72f;
    float h = -dl * big * (net * 25e-6f + net2 * 11e-6f - (1 - pillow) * 10e-6f) - pit * 16e-6f;
    float rd = rA ? rA[i] * smooth(0, .75f, ridgeMask[i]) : 0; float worn = .75f + .35f * fbm(mul(p, .35f), 3);
    h += rd * 19e-6f * worn; h += palmar * fbm(mul(p, 1.6f), 3) * 14e-6f; h += dorsal * fbm(mul(p, 2.6f), 2) * 6e-6f;
    micro[i] = h; relief[i] = -fold * .17e-3f;
    // wrist creases, palm side
    if (t.p.z > -.03f && t.p.z < .05f && t.n.y < .2f) { float X = p.x, m = smooth(.15f, -.35f, t.n.y), wv = vnoise(V(X * .12f, 3, 1)) * 1.2f + vnoise(V(X * .5f, 8, 1)) * .3f;
      static const float at[4] = {-2.5f, 5.5f, 9.f, 17.f}, dp[4] = {.17f, .2f, .08f, .07f}; for (int k = 0; k < 4; k++) { float d = p.z - (at[k] + .006f * X * X + wv + vnoise(V(X * .1f, k * 9.f, 7)) * 1.4f), g = dp[k] * m * expf(-powf(fabsf(d) / .42f, 1.2f)) * smooth(24, 14, fabsf(X + 2)); relief[i] = fminf(relief[i], -g * 1e-3f); foldc = fmaxf(foldc, g * 2.2f); } }
    // --- pigment
    float big1 = fbm(mul(p, .045f), 3), blot = fbm(mul(p, .16f), 3), small = fbm(mul(p, .7f), 2);
    float M = lerp(1.0f + .34f * kn + .07f * foldc, .40f + .10f * smooth(0, 1, side), palmar) + big1 * .16f * dorsal + blot * .09f + small * .06f * dorsal + dorsal * (net * .10f + net2 * .04f + tone * .07f) + pit * .5f * hairy;
    M = lerp(M, lerp(1 + big1 * .16f + blot * .09f + small * .06f + net * .08f + tone * .06f + pit * .5f * hairy, .74f + blot * .06f + net * .05f, smooth(.1f, -.8f, t.n.y)), aw);
    // sun spots, very few
    float s1, s2; uint32_t sid; worley(mul(p, 1 / 13.f), 1, &s1, &s2, &sid); if (h01(sid * 31u) > .72f) M += .42f * dorsal * smooth(.10f, .03f, s1 + .03f * small) ;
    float tipr = pl.k == last(pl.f) - 1 ? gauss(pl.tip / 12.5f) * smooth(.12f, .55f, pl.t) : 0, pad = 0;
    if (palmar > 0 && pl.k > 0) pad = gauss((pl.t - .5f) / .42f) * .22f;
    float emin = palmar * smooth(10, 95, t.broad); // the fleshy mounds
    float B = 1 + palmar * (.10f + .58f * tipr + pad + .42f * emin + .30f * blot + .16f * small - .06f) + dorsal * (.34f * kn + .55f * tipr + .16f * blot + .05f * small) + .12f * side;
    B = lerp(B, .86f + .2f * blot + .05f * small, aw);
    // --- oil: sheen comes and goes over centimetres; knuckles are dry
    oil[i] = .5f + .34f * big1 + .22f * blot + .12f * small - .22f * kn * dorsal + .12f * palmar * (1 - emin) + tone * .16f * dorsal;
    mel[i] = M; blood[i] = B; vein[i] = 0; scar[i] = foldc;
  }
}

static float *blurF(const float *a, int r) { // box x3, good enough for cavity
  float *s = malloc((size_t)R * R * 4), *t = malloc((size_t)R * R * 4); memcpy(s, a, (size_t)R * R * 4);
  for (int it = 0; it < 2; it++) { for (int y = 0; y < R; y++) { float q = 0; for (int x = -r; x < R; x++) { if (x + r < R) q += s[(size_t)y * R + x + r]; if (x - r - 1 >= 0) q -= s[(size_t)y * R + x - r - 1]; if (x >= 0) t[(size_t)y * R + x] = q / (2 * r + 1); } }
    float *q = calloc(R, 4); for (int y = -r; y < R; y++) { if (y + r < R) for (int x = 0; x < R; x++) q[x] += t[(size_t)(y + r) * R + x]; if (y - r - 1 >= 0) for (int x = 0; x < R; x++) q[x] -= t[(size_t)(y - r - 1) * R + x]; if (y >= 0) for (int x = 0; x < R; x++) s[(size_t)y * R + x] = q[x] / (2 * r + 1); } free(q); }
  free(t); return s;
}

int main(int c, char **v) {
  load(v[1]); R = c > 3 ? atoi(v[3]) : 4096; K = R / 2048.f; TR = R > 2048 ? R / 2 : R; if (getenv("THREADS")) THREADS = atoi(getenv("THREADS"));
  T = raster(TR, 6); size_t N = (size_t)R * R;
  float **all[] = {&micro, &relief, &ridgeMask, &scar, &mel, &blood, &vein, &oil, &goose}; for (int i = 0; i < 9; i++) *all[i] = calloc(N, 4);
  for (size_t i = 0; i < N; i++) { mel[i] = 1; blood[i] = 1; oil[i] = .5f; } // neutral ground so mips never pull in a dark edge
  ridges(); fprintf(stderr, "ridges\n"); rows(R, skinRow, 0); fprintf(stderr, "skin\n");
  float *g = calloc(N, 4), *red = calloc(N, 4);
  for (unsigned i = 0; i < sizeof PALM / sizeof *PALM; i++) { PALM[i].width *= 1.15f; PALM[i].depth *= 1.12f; groove(g, PALM + i, PX, .55f, i + 3, .34f, .05f, red); }
  // small lines nobody has a name for: up and down the palm, across the thenar, around every crease
  float *g2 = calloc(N, 4);
  for (int i = 0; i < 520; i++) {
    #define RN(k) h01(hash3(i, k, 77))
    float X, Y, a, L; int zone = i % 10; line l = {4};
    if (zone < 3) { X = 220 + 420 * RN(1); Y = 480 + 260 * RN(2); a = 1.57f + (RN(3) - .5f) * 1.1f; L = 25 + 70 * RN(4); }
    else if (zone < 6) { X = 480 + 230 * RN(1); Y = 690 + 300 * RN(2); a = (RN(9) > .5f ? .15f : 1.9f) + (RN(3) - .5f) * .8f; L = 20 + 70 * RN(4); }
    else if (zone < 7) { X = 215 + 230 * RN(1); Y = 740 + 300 * RN(2); a = (RN(9) > .5f ? -.4f : 1.2f) + (RN(3) - .5f) * .9f; L = 20 + 60 * RN(4); }
    else { const line *b = PALM + 11 + (int)(RN(5) * 21); float s = .1f + .8f * RN(6), x1, y1; spline(b, s, &X, &Y); spline(b, s + .05f, &x1, &y1); a = atan2f(y1 - Y, x1 - X) + (RN(9) > .4f ? 1.57f : 0) + (RN(3) - .5f) * .7f; float o = (RN(7) - .5f) * 46; X += o * sinf(a); Y += o * cosf(a); L = 10 + 26 * RN(4); }
    for (int k = 0; k < 4; k++) { float s = (k / 3.f - .5f) * L, b = (RN(8) - .5f) * .9f * (k / 3.f - .5f); l.pt[k][0] = X + cosf(a + b) * s; l.pt[k][1] = Y + sinf(a + b) * s; }
    l.width = .75f + .5f * RN(11); l.depth = (24 + 52 * RN(12) * RN(12)) * 1e-6f; l.red = .25f; groove(g2, &l, PX, .5f, i + 200, .8f, .06f, red);
  }
  float *vn = calloc(N, 4); for (unsigned i = 0; i < sizeof VEINS / sizeof *VEINS; i++) groove(vn, VEINS + i, 0, 5.f, i + 90, 0, .011f, 0);
  for (size_t i = 0; i < N; i++) { float m = smooth(0, .4f, ridgeMask[i]); relief[i] -= fmaxf(g[i], g2[i] * .8f) * (.35f + .65f * m); micro[i] *= 1 - .8f * smooth(0, .22e-3f, g[i]); vein[i] = clampf(vn[i] / .34e-3f, 0, 1); blood[i] += red[i] * .20f; mel[i] += red[i] * .07f; scar[i] = fmaxf(scar[i], red[i]); }
  float *tot = malloc(N * 4); for (size_t i = 0; i < N; i++) tot[i] = relief[i] + micro[i] * 1.6f;
  float *lo = blurF(tot, 7 * K);
  // write: micro at full size, everything else at half
  uint8_t *o = malloc(N * 4); char f[512]; int H = R / 2;
  for (size_t i = 0; i < N; i++) o[i] = clampf(.5f + micro[i] / 160e-6f, 0, 1) * 255 + .5f;
  snprintf(f, 512, "%s/micro.raw", v[2]); save(f, o, N);
  #define HALF(A, x, y) ((A[(size_t)(y) * 2 * R + (x) * 2] + A[(size_t)(y) * 2 * R + (x) * 2 + 1] + A[(size_t)((y) * 2 + 1) * R + (x) * 2] + A[(size_t)((y) * 2 + 1) * R + (x) * 2 + 1]) * .25f)
  uint8_t *a = o, *w = malloc((size_t)H * H * 3), *r = malloc((size_t)H * H), *cv = malloc((size_t)H * H);
  for (int y = 0; y < H; y++) for (int x = 0; x < H; x++) { size_t j = (size_t)y * H + x, i = j * 3;
    #define B8(v) (uint8_t)(clampf(v, 0, 1) * 255 + .5f)
    a[i] = B8(HALF(mel, x, y) / 2); a[i + 1] = B8(HALF(blood, x, y) / 2.5f); a[i + 2] = B8(HALF(vein, x, y));
    r[j] = B8(.9f + HALF(relief, x, y) / .7e-3f); cv[j] = B8(.5f + (HALF(tot, x, y) - HALF(lo, x, y)) / 240e-6f);
    w[i] = B8(HALF(oil, x, y)); w[i + 1] = B8(HALF(goose, x, y)); w[i + 2] = B8(HALF(ridgeMask, x, y)); }
  snprintf(f, 512, "%s/tone.raw", v[2]); save(f, a, (size_t)H * H * 3); snprintf(f, 512, "%s/wear.raw", v[2]); save(f, w, (size_t)H * H * 3);
  snprintf(f, 512, "%s/relief.raw", v[2]); save(f, r, (size_t)H * H); snprintf(f, 512, "%s/cavity.raw", v[2]); save(f, cv, (size_t)H * H);
}
