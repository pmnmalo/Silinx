/* The programs test/cortexa-programs.test.js runs on the Cortex-A9 emulator (#4690), compiled for it at several
 * optimisations. The same file built for the computer that develops Silinx (cc -DNATIVE) prints what each gives there:
 * expected.json, the reference, made apart from the emulator (README.md). Only exact-width integers, no address in a
 * result, no undefined behaviour: the result is the same on any computer. */
#include <stdint.h>
#include <stddef.h>
#include <stdarg.h>

static uint32_t state;
static uint32_t rnd(void) { state ^= state << 13; state ^= state >> 17; state ^= state << 5; return state; }
static uint32_t mix(uint32_t h, uint32_t v) { h ^= v; h *= 0x01000193u; return h ^ (h >> 15); }

/* SHA-256 of "abc" and of 1000 bytes: the shifts, the rotations, the loads of bytes */
static const uint32_t K[64] = {
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2 };
#define ROR(x, n) ((x) >> (n) | (x) << (32 - (n)))
static void block(uint32_t *h, const uint8_t *p) {
  uint32_t w[64], s[8];
  for (int i = 0; i < 16; i++, p += 4) w[i] = (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3];
  for (int i = 16; i < 64; i++) w[i] = w[i-16] + (ROR(w[i-15],7) ^ ROR(w[i-15],18) ^ w[i-15] >> 3) + w[i-7] + (ROR(w[i-2],17) ^ ROR(w[i-2],19) ^ w[i-2] >> 10);
  for (int i = 0; i < 8; i++) s[i] = h[i];
  for (int i = 0; i < 64; i++) {
    uint32_t a = s[7] + (ROR(s[4],6) ^ ROR(s[4],11) ^ ROR(s[4],25)) + ((s[4] & s[5]) ^ (~s[4] & s[6])) + K[i] + w[i];
    uint32_t b = (ROR(s[0],2) ^ ROR(s[0],13) ^ ROR(s[0],22)) + ((s[0] & s[1]) ^ (s[0] & s[2]) ^ (s[1] & s[2]));
    s[7] = s[6]; s[6] = s[5]; s[5] = s[4]; s[4] = s[3] + a; s[3] = s[2]; s[2] = s[1]; s[1] = s[0]; s[0] = a + b;
  }
  for (int i = 0; i < 8; i++) h[i] += s[i];
}
uint32_t digest[8];
static void sha256(const uint8_t *m, uint32_t n) {
  static const uint32_t H[8] = { 0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19 };
  uint8_t last[128];
  uint32_t i = 0, k = 0;
  for (int j = 0; j < 8; j++) digest[j] = H[j];
  for (; i + 64 <= n; i += 64) block(digest, m + i);
  for (; i < n; i++) last[k++] = m[i];
  last[k++] = 0x80;
  while (k % 64 != 56) last[k++] = 0;
  for (int j = 7; j >= 0; j--) last[k++] = (uint8_t)(((uint64_t)n * 8) >> (8 * j));
  for (uint32_t j = 0; j < k; j += 64) block(digest, last + j);
}
uint32_t sha_abc(void) { sha256((const uint8_t *)"abc", 3); return digest[0]; }
uint32_t sha_long(void) { static uint8_t m[1000]; for (int i = 0; i < 1000; i++) m[i] = (uint8_t)(i * 7); sha256(m, 1000); return digest[7]; }

/* CRC-32 of "123456789" */
uint32_t crc32(void) {
  uint32_t c = ~0u;
  for (const char *s = "123456789"; *s; s++) { c ^= (uint8_t)*s; for (int k = 0; k < 8; k++) c = c & 1 ? c >> 1 ^ 0xedb88320u : c >> 1; }
  return ~c;
}

/* 64-bit arithmetic: products, sums, shifts by a variable, comparisons, and the library's divisions */
uint32_t wide(void) {
  uint32_t h = 1; state = 11;
  for (int i = 0; i < 300; i++) {
    uint64_t a = (uint64_t)rnd() << 32 | rnd(), b = (uint64_t)rnd() << 32 | rnd();
    int64_t s = (int64_t)a; unsigned n = b & 63;
    uint64_t v[] = { a + b, a - b, a * b, a << n, a >> n, a / (b >> n | 1), a % (b >> n | 1), a > b, s > (int64_t)b, (uint64_t)(uint32_t)a * (uint32_t)b, (uint64_t)((int64_t)(int32_t)a * (int32_t)b) };
    for (unsigned k = 0; k < sizeof v / sizeof *v; k++) h = mix(mix(h, (uint32_t)v[k]), (uint32_t)(v[k] >> 32));
    h = mix(h, (uint32_t)(s / ((int64_t)(b >> 9) - 0x20000000000000 + 1)));
  }
  return h;
}

/* 32-bit and narrower: divisions by constants and variables, signed halves and bytes, shifts, saturation */
uint32_t narrow(void) {
  uint32_t h = 2; state = 77;
  for (int i = 0; i < 1000; i++) {
    uint32_t a = rnd(), b = rnd() >> (a & 31); int32_t s = (int32_t)a, t = (int32_t)(b | 1);
    int16_t x = (int16_t)a, y = (int16_t)(a >> 16); int8_t c = (int8_t)b;
    h = mix(h, a / 10 + a % 1000 + a / (b | 1)); h = mix(h, (uint32_t)(s / 7 + s % 13)); h = mix(h, (uint32_t)(s / (t == -1 ? 3 : t)));
    h = mix(h, (uint32_t)(x * y + c)); h = mix(h, (uint32_t)((x + y) / 2)); h = mix(h, (uint32_t)(x < y ? x - c : y ^ c));
    h = mix(h, (a << (b & 31)) | (a >> (b & 15))); h = mix(h, (a & 0xff00ff00u) >> 8 | (a & 0x00ff00ffu) << 8);
    h = mix(h, (uint32_t)(s < -100000 ? -100000 : s > 99999 ? 99999 : s)); h = mix(h, a == b ? 1 : a < b ? 2 : 3);
  }
  return h;
}

/* recursion and pointers to functions: a quicksort */
static int up(int32_t a, int32_t b) { return a < b; }
static int down(int32_t a, int32_t b) { return a > b; }
static void sort(int32_t *v, int lo, int hi, int (*before)(int32_t, int32_t)) {
  if (lo >= hi) return;
  int i = lo, j = hi; int32_t p = v[(lo + hi) / 2];
  while (i <= j) { while (before(v[i], p)) i++; while (before(p, v[j])) j--; if (i <= j) { int32_t t = v[i]; v[i++] = v[j]; v[j--] = t; } }
  sort(v, lo, j, before); sort(v, i, hi, before);
}
uint32_t sorting(void) {
  static int32_t v[500]; uint32_t h = 3; state = 5;
  for (int i = 0; i < 500; i++) v[i] = (int32_t)rnd();
  sort(v, 0, 499, up);
  for (int i = 1; i < 500; i++) if (v[i - 1] > v[i]) return 0;
  for (int i = 0; i < 500; i++) h = mix(h, (uint32_t)v[i]);
  sort(v, 0, 499, down);
  for (int i = 0; i < 500; i++) h = mix(h, (uint32_t)v[i]);
  return h;
}

/* structures by value, bit fields, unions of widths, a switch's table, variable arguments, strings */
struct shape { uint8_t kind; int16_t w, h; uint32_t flags : 5, depth : 11; int32_t bias : 9; uint64_t id; };
static struct shape grow(struct shape s, int k) { s.w = (int16_t)(s.w * k); s.h = (int16_t)(s.h - k); s.depth += (unsigned)k; s.bias -= k; s.id = s.id * 31 + s.flags; s.flags ^= (unsigned)k; return s; }
static uint32_t sum(int n, ...) { va_list a; uint32_t t = 0; va_start(a, n); for (int i = 0; i < n; i++) t = t * 3 + (i & 1 ? (uint32_t)(va_arg(a, uint64_t) >> 7) : va_arg(a, uint32_t)); va_end(a); return t; }
static uint32_t run_op(uint32_t op, uint32_t a, uint32_t b) {
  switch (op) { case 0: return a + b; case 1: return a - b; case 2: return a * b; case 3: return a & b; case 4: return a | b; case 5: return a ^ b;
    case 6: return a << (b & 31); case 7: return a >> (b & 31); case 8: return (uint32_t)((int32_t)a >> (b & 31)); case 9: return ~a; default: return op; }
}
uint32_t structures(void) {
  uint32_t h = 4; struct shape s = { 3, 100, -200, 17, 1000, -100, 0x123456789abcdefull }; char text[40]; state = 9;
  for (int i = 0; i < 200; i++) {
    s = grow(s, i % 7 - 3);
    h = mix(h, s.kind + (uint32_t)s.w * 3 + (uint32_t)s.h * 5 + s.flags * 7 + s.depth * 11 + (uint32_t)s.bias * 13 + (uint32_t)(s.id >> 20));
    h = mix(h, run_op(rnd() % 12, rnd(), rnd()));
    h = mix(h, sum(5, rnd(), (uint64_t)rnd() << 20, rnd(), (uint64_t)rnd() << 9, rnd()));
    int n = 0; for (uint32_t v = rnd(); v; v /= 10) text[n++] = (char)('0' + v % 10);
    text[n] = 0; for (const char *p = text; *p; p++) h = mix(h, (uint8_t)*p);
  }
  return h;
}

/* a matrix's product and the library's memcpy, memset and memmove at every alignment */
void *memcpy(void *, const void *, size_t); void *memset(void *, int, size_t); void *memmove(void *, const void *, size_t);
uint32_t memory(void) {
  static int32_t a[12][12], b[12][12]; static uint8_t m[200]; uint32_t h = 5; state = 21;
  for (int i = 0; i < 12; i++) for (int j = 0; j < 12; j++) { a[i][j] = (int32_t)(rnd() >> 20); b[i][j] = (int32_t)(rnd() >> 20) - 2048; }
  for (int i = 0; i < 12; i++) for (int j = 0; j < 12; j++) { int32_t t = 0; for (int k = 0; k < 12; k++) t += a[i][k] * b[k][j]; h = mix(h, (uint32_t)t); }
  for (int i = 0; i < 200; i++) m[i] = (uint8_t)rnd();
  for (volatile int n = 0; n < 24; n++) { memcpy(m + 100 + n % 5, m + n % 7, 20u + (unsigned)n); memset(m + 60 + n, n, (unsigned)n % 9); memmove(m + 3 + n % 4, m + n % 6, 50u + (unsigned)n); }
  for (int i = 0; i < 200; i++) h = mix(h, m[i]);
  return h;
}

/* floating point done by the library, in integers */
uint32_t soft_float(void) {
  uint32_t h = 6; state = 33;
  for (int i = 1; i < 200; i++) {
    double x = (double)(int32_t)rnd() / 1024.0, y = (double)(rnd() >> 12) + 0.5; float f = (float)(rnd() >> 8) * 0.25f;
    volatile double z = x * y; z = z / (y + 1.0); z = z - x;   /* (volatile: no operations contracted into one) */
    union { double d; uint64_t u; } u = { z }; union { float f; uint32_t u; } g; volatile float e = f / 3.0f; g.f = e;
    h = mix(mix(h, (uint32_t)u.u), (uint32_t)(u.u >> 32)); h = mix(h, g.u); h = mix(h, (uint32_t)(int32_t)(x / 7.0)); h = mix(h, x < y);
  }
  return h;
}

#ifdef NATIVE
#include <stdio.h>
#define SHOW(f) printf("  \"%s\": %u", #f, f())
int main(void) {
  puts("{"); SHOW(sha_abc); puts(","); SHOW(sha_long); puts(","); SHOW(crc32); puts(","); SHOW(wide); puts(","); SHOW(narrow); puts(",");
  SHOW(sorting); puts(","); SHOW(structures); puts(","); SHOW(memory); puts(","); SHOW(soft_float); puts("\n}");
}
#endif
