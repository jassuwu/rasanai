// Shared by the skin baker: vectors, noise, mesh rasteriser, thread pool.
#include <math.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef struct { float x, y, z; } v3;
static inline v3 V(float x, float y, float z) { return (v3){x, y, z}; }
static inline v3 add(v3 a, v3 b) { return V(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline v3 sub(v3 a, v3 b) { return V(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline v3 mul(v3 a, float s) { return V(a.x * s, a.y * s, a.z * s); }
static inline float dot(v3 a, v3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline v3 cross(v3 a, v3 b) { return V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
static inline float len(v3 a) { return sqrtf(dot(a, a)); }
static inline v3 norm(v3 a) { float l = len(a); return l > 1e-12f ? mul(a, 1 / l) : a; }
static inline float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static inline float smooth(float a, float b, float x) { float t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
static inline float lerp(float a, float b, float t) { return a + (b - a) * t; }
static inline float gauss(float x) { return expf(-x * x); }
static inline v3 qrot(const float *q, v3 v) { v3 u = V(q[0], q[1], q[2]), t = mul(cross(u, v), 2); return add(add(v, mul(t, q[3])), cross(u, t)); }
static inline v3 qunrot(const float *q, v3 v) { float c[4] = {-q[0], -q[1], -q[2], q[3]}; return qrot(c, v); }
static inline uint32_t hash3(int x, int y, int z) { uint32_t h = (uint32_t)x * 0x8da6b343u ^ (uint32_t)y * 0xd8163841u ^ (uint32_t)z * 0xcb1ab31fu; h ^= h >> 15; h *= 0x2c1b3c6du; h ^= h >> 12; h *= 0x297a2d39u; h ^= h >> 15; return h; }
static inline float h01(uint32_t h) { return (h & 0xffffff) / 16777216.0f; }
static inline float vnoise(v3 p) {
  int X = floorf(p.x), Y = floorf(p.y), Z = floorf(p.z); float x = p.x - X, y = p.y - Y, z = p.z - Z;
  x = x * x * x * (x * (x * 6 - 15) + 10); y = y * y * y * (y * (y * 6 - 15) + 10); z = z * z * z * (z * (z * 6 - 15) + 10);
  float r = 0; for (int i = 0; i < 8; i++) { int a = i & 1, b = i >> 1 & 1, c = i >> 2; r += h01(hash3(X + a, Y + b, Z + c)) * (a ? x : 1 - x) * (b ? y : 1 - y) * (c ? z : 1 - z); }
  return r * 2 - 1;
}
static inline float fbm(v3 p, int o) { float s = 0, a = 0.5f; for (int i = 0; i < o; i++) { s += a * vnoise(p); p = add(mul(p, 2.03f), V(17.1f, 9.2f, 31.7f)); a *= 0.5f; } return s; }
/** distance to the nearest and second nearest feature point of a jittered grid */
static inline void worley(v3 p, float jitter, float *f1, float *f2, uint32_t *id) {
  int X = floorf(p.x), Y = floorf(p.y), Z = floorf(p.z); *f1 = *f2 = 9; *id = 0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    uint32_t h = hash3(X + i, Y + j, Z + k), g = h * 0x9e3779b1u, m = g * 0x85ebca6bu;
    v3 c = V(X + i + 0.5f + (h01(h) - 0.5f) * jitter, Y + j + 0.5f + (h01(g >> 4) - 0.5f) * jitter, Z + k + 0.5f + (h01(m >> 3) - 0.5f) * jitter);
    float d = len(sub(c, p)); if (d < *f1) { *f2 = *f1; *f1 = d; *id = h; } else if (d < *f2) *f2 = d;
  }
}
typedef struct { v3 p, n; float fine, mid, broad; int8_t isl; } texel;

typedef void (*rowfn)(int y, void *ctx);
typedef struct { rowfn f; void *ctx; int n; _Atomic int next; } job;
static void *worker(void *a) { job *j = a; int y; while ((y = __atomic_fetch_add((int *)&j->next, 1, __ATOMIC_RELAXED)) < j->n) j->f(y, j->ctx); return 0; }
static int THREADS = 6;
static void rows(int n, rowfn f, void *ctx) { job j = {f, ctx, n, 0}; pthread_t t[16]; for (int i = 0; i < THREADS; i++) pthread_create(&t[i], 0, worker, &j); for (int i = 0; i < THREADS; i++) pthread_join(t[i], 0); }

static uint32_t NV, NT; static float *VB; static uint32_t *TB; static float FR[5][5][7];
static void load(const char *path) {
  FILE *f = fopen(path, "rb"); uint32_t h[2]; fread(h, 4, 2, f); NV = h[0]; NT = h[1];
  VB = malloc(NV * 48); TB = malloc(NT * 12); fread(VB, 48, NV, f); fread(TB, 12, NT, f); fread(FR, 4, 175, f); fclose(f);
}
/** surface attributes per texel, grown a few texels past every seam so filtering never sees a hole */
static texel *raster(int R, int grow) {
  texel *T = calloc((size_t)R * R, sizeof(texel)); for (size_t i = 0; i < (size_t)R * R; i++) T[i].isl = -1;
  for (uint32_t t = 0; t < NT; t++) {
    float *a = VB + TB[t * 3] * 12, *b = VB + TB[t * 3 + 1] * 12, *c = VB + TB[t * 3 + 2] * 12;
    float ax = a[6] * R - .5f, ay = a[7] * R - .5f, bx = b[6] * R - .5f, by = b[7] * R - .5f, cx = c[6] * R - .5f, cy = c[7] * R - .5f;
    float D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (fabsf(D) < 1e-9f) continue;
    int x0 = ceilf(fminf(ax, fminf(bx, cx)) - .01f), x1 = floorf(fmaxf(ax, fmaxf(bx, cx)) + .01f), y0 = ceilf(fminf(ay, fminf(by, cy)) - .01f), y1 = floorf(fmaxf(ay, fmaxf(by, cy)) + .01f);
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
      if (x < 0 || y < 0 || x >= R || y >= R) continue;
      float v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / D, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / D, u = 1 - v - w;
      if (u < -.002f || v < -.002f || w < -.002f) continue;
      texel *o = T + (size_t)y * R + x; float *q = (float *)o; for (int k = 0; k < 6; k++) q[k] = a[k] * u + b[k] * v + c[k] * w;
      o->n = norm(o->n); o->fine = a[8] * u + b[8] * v + c[8] * w; o->mid = a[9] * u + b[9] * v + c[9] * w; o->broad = a[10] * u + b[10] * v + c[10] * w; o->isl = (int8_t)a[11];
    }
  }
  for (int g = 0; g < grow; g++) {
    int8_t *was = malloc((size_t)R * R); for (size_t i = 0; i < (size_t)R * R; i++) was[i] = T[i].isl;
    for (int y = 1; y < R - 1; y++) for (int x = 1; x < R - 1; x++) {
      size_t i = (size_t)y * R + x; if (was[i] >= 0) continue;
      for (int k = 0; k < 8; k++) { static const int dx[] = {1, -1, 0, 0, 1, 1, -1, -1}, dy[] = {0, 0, 1, -1, 1, -1, 1, -1}; size_t j = i + dy[k] * R + dx[k]; if (was[j] < 0) continue;
        texel a = T[j]; int x2 = x + 2 * dx[k], y2 = y + 2 * dy[k]; size_t j2 = (size_t)y2 * R + x2;
        if (x2 >= 0 && y2 >= 0 && x2 < R && y2 < R && was[j2] == was[j]) a.p = add(a.p, sub(a.p, T[j2].p)); // carry the slope over the edge
        T[i] = a; break; }
    }
    free(was);
  }
  return T;
}
static void save(const char *path, const void *d, size_t n) { FILE *f = fopen(path, "wb"); fwrite(d, 1, n, f); fclose(f); }
