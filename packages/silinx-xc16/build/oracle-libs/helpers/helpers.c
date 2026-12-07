/* @silinx/xc16's oracle (#7810): the runtime's helpers, every one cc1 calls, on edge cases: 32-bit division and
   remainders, 64-bit products, quotients, remainders, shifts, comparisons and bit counts, float and long double (IEEE
   single and double) arithmetic, comparisons and conversions. The results go to out[] (RAM from 0x1000, 16-bit words,
   least significant first), then RA0..RA7 show 0xA5. XC16's own build (its libraries' helpers) and Silinx's (GCC's
   libgcc2.c and fp-bit.c) are compared result by result in the PIC24 emulator, and against JavaScript's arithmetic.
   No out-of-range conversion (undefined in C) and no division by zero; XC16_LIBS (XC16's build) leaves out the bit counts. */
#include <xc.h>
#include <stdint.h>

__asm__(".section __FWDT.sec, code\n\t.pword 0xFFFF9F\n\t.section __FICD.sec, code\n\t.pword 0xFFFFDF\n\t.text");

#define COUNT(a) (sizeof (a) / sizeof (a)[0])
volatile int32_t s32[] = { 123456789L, -987654L, 7L, -1L, 0x7fffffffL, -65536L, 1L, -2147483647L };
volatile uint32_t u32[] = { 0xdeadbeefUL, 1UL, 65535UL, 65536UL, 0x80000000UL, 3UL, 0xffffffffUL, 1000000007UL };
volatile int64_t s64[] = { 1234567890123456789LL, -98765432109876LL, 3LL, -1LL, 0x7fffffffffffffffLL, -4294967296LL, 4294967297LL };
volatile uint64_t u64[] = { 0xfedcba9876543210ULL, 1ULL, 0xffffffffULL, 0x100000000ULL, 0x8000000000000000ULL, 10ULL, 0xffffffffffffffffULL };
volatile uint8_t shifts[] = { 0, 1, 13, 31, 32, 33, 63 };
volatile float f32[] = { 0.0f, -0.0f, 1.0f, -1.5f, 3.14159265f, 0.1f, 1e-40f, 1.17549435e-38f, 3.0e38f, -7.0e-3f,
  1.0f / 0.0f, -1.0f / 0.0f, 0.0f / 0.0f, 16777217.0f };
volatile long double f64[] = { 0.0L, -0.0L, 1.0L, -1.5L, 3.141592653589793L, 0.1L, 5e-324L, 2.2250738585072014e-308L,
  1.7e308L, -7.0e-3L, 1.0L / 0.0L, -1.0L / 0.0L, 0.0L / 0.0L, 9007199254740993.0L };
/* in range of every integer type they convert to */
volatile float fin[] = { 0.0f, -0.0f, 1.5f, -1.5f, 2.5f, 0.999f, 32767.0f, -32768.0f, 123456.7f, -2147483520.0f, 2147483520.0f };
volatile long double din[] = { 0.0L, -0.0L, 1.5L, -1.5L, 2.5L, 0.999L, 32767.0L, -32768.0L, 123456.7L, -2147483648.0L, 2147483647.0L };
volatile int16_t s16[] = { 0, 1, -1, 32767, -32768, 12345 };

uint16_t out[8600] __attribute__((address(0x1000)));
static uint16_t *p;

static void w16(uint16_t x) { *p++ = x; }
static void w32(uint32_t x) { w16((uint16_t)x); w16((uint16_t)(x >> 16)); }
static void w64(uint64_t x) { w32((uint32_t)x); w32((uint32_t)(x >> 32)); }
static void wf(float x) { union { float f; uint32_t u; } v; v.f = x; w32(v.u); }
static void wd(long double x) { union { long double d; uint64_t u; } v; v.d = x; w64(v.u); }

static void integers(void) {
  unsigned int i, j;
  for (i = 0; i < COUNT(s32); i++) for (j = 0; j < COUNT(s32); j++) {
    w32(s32[i] / s32[j]); w32(s32[i] % s32[j]); w32(u32[i] / u32[j]); w32(u32[i] % u32[j]);
  }
  for (i = 0; i < COUNT(s64); i++) for (j = 0; j < COUNT(s64); j++) {
    w64(s64[i] * s64[j]); w64(s64[i] / s64[j]); w64(s64[i] % s64[j]); w64(u64[i] / u64[j]); w64(u64[i] % u64[j]);
    w16((s64[i] < s64[j]) | (u64[i] < u64[j]) << 1 | (s64[i] == s64[j]) << 2 | (s64[i] >= s64[j]) << 3);
  }
  for (i = 0; i < COUNT(s64); i++) for (j = 0; j < COUNT(shifts); j++) {
    w64(u64[i] << shifts[j]); w64(s64[i] >> shifts[j]); w64(u64[i] >> shifts[j]);
  }
}

/* the bit counts' helpers (__clzsi2, __ctzdi2, __popcountdi2…), which XC16's own libraries lack (its build, XC16_LIBS,
   leaves them out); popcount and parity of a long crash XC16's cc1 itself (an unrecognizable insn), so are not here */
static void bits(void) {
#ifndef XC16_LIBS
  unsigned int i;
  for (i = 0; i < COUNT(u32); i++) { w16(__builtin_clzl(u32[i])); w16(__builtin_ctzl(u32[i])); w16(__builtin_ffsl(s32[i])); }
  for (i = 0; i < COUNT(u64); i++) {
    w16(__builtin_clzll(u64[i])); w16(__builtin_ctzll(u64[i])); w16(__builtin_ffsll(s64[i]));
    w16(__builtin_popcountll(u64[i])); w16(__builtin_parityll(u64[i]));
  }
#endif
}

static void floats(void) {
  unsigned int i, j;
  for (i = 0; i < COUNT(f32); i++) for (j = 0; j < COUNT(f32); j++) {
    float a = f32[i], b = f32[j];
    wf(a + b); wf(a - b); wf(a * b); wf(a / b);
    w16((a < b) | (a <= b) << 1 | (a > b) << 2 | (a >= b) << 3 | (a == b) << 4 | (a != b) << 5);
  }
  for (i = 0; i < COUNT(f32); i++) { wf(-f32[i]); wd(f32[i]); }
  for (i = 0; i < COUNT(fin); i++) {
    w16((uint16_t)(int16_t)fin[i]); w32((uint32_t)(int32_t)fin[i]); w64((uint64_t)(int64_t)fin[i]);
    if (fin[i] >= 0) { w16((uint16_t)fin[i]); w32((uint32_t)fin[i]); w64((uint64_t)fin[i]); }
  }
}

static void doubles(void) {
  unsigned int i, j;
  for (i = 0; i < COUNT(f64); i++) for (j = 0; j < COUNT(f64); j++) {
    long double a = f64[i], b = f64[j];
    wd(a + b); wd(a - b); wd(a * b); wd(a / b);
    w16((a < b) | (a <= b) << 1 | (a > b) << 2 | (a >= b) << 3 | (a == b) << 4 | (a != b) << 5);
  }
  for (i = 0; i < COUNT(f64); i++) { wd(-f64[i]); wf((float)f64[i]); }
  for (i = 0; i < COUNT(din); i++) {
    w16((uint16_t)(int16_t)din[i]); w32((uint32_t)(int32_t)din[i]); w64((uint64_t)(int64_t)din[i]);
    if (din[i] >= 0) { w16((uint16_t)din[i]); w32((uint32_t)din[i]); w64((uint64_t)din[i]); }
  }
}

static void conversions(void) {
  unsigned int i;
  for (i = 0; i < COUNT(s16); i++) { wf(s16[i]); wf((uint16_t)s16[i]); wd(s16[i]); wd((uint16_t)s16[i]); }
  for (i = 0; i < COUNT(s32); i++) { wf(s32[i]); wf(u32[i]); wd(s32[i]); wd(u32[i]); }
  for (i = 0; i < COUNT(s64); i++) { wf(s64[i]); wf(u64[i]); wd(s64[i]); wd(u64[i]); }
}

int main(void) {
  ANSA = 0;
  TRISA = 0xff00;
  p = out;
  integers();
  floats();
  doubles();
  conversions();
  bits();
  w16(0xd0e5);
  LATA = 0xa5;
  for (;;) { }
}
