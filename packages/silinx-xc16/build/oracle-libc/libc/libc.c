/* @silinx/xc16's oracle (#7816): the C library, as a program written for XC16 uses it: <stdio.h>'s sprintf and snprintf,
   <string.h>, <stdlib.h> (conversions, qsort, bsearch, the heap), <ctype.h>, <math.h>, <setjmp.h>. Each result written as
   text to out[] (at 0x1000), the cases separated by '|', then LATA 0xa5. Built by XC16 with its own libraries
   (-DXC16_LIBS) and by the package with picolibc: the same text but where build/oracle-libc.json lists a difference. */
#include <xc.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <ctype.h>
#include <math.h>
#include <setjmp.h>

__asm__(".section __FWDT.sec, code\n\t.pword 0xFFFF9F\n\t.section __FICD.sec, code\n\t.pword 0xFFFFDF\n\t.text");

char out[2048] __attribute__((address(0x1000)));
static char *p = out;
static jmp_buf env;
static volatile int depth = 6;

#define put(...) (p += sprintf(p, __VA_ARGS__), *p++ = '|', *p = 0)

static int cmp(const void *a, const void *b) { return *(const int *)a - *(const int *)b; }
static void deep(int n) { if (n == 0) longjmp(env, 42); deep(n - 1); }

static void formats(void) {
  char small[8];
  put("%d %i %u %x %X %o", -123, 456, 65535u, 0xbeef, 0xbeef, 8);
  put("%ld %lu %lx", -1234567L, 4000000000UL, 0xdeadbeefUL);
  put("%5d|%-5d|%05d|%+d|% d", 42, 42, 42, 42, 42);
  put("%c%c%c %s %.2s %8s %-8s", 'a', 'b', 'c', "str", "xyz", "right", "left");
  put("%%");
  put("%f %f %f", 0.0f, 1.5f, -2.25f);
  put("%.3f %.0f %.1f %10.4f", 3.14159f, 2.5f, 0.05f, 123.456f);
  put("%e %.2e %E", 12345.678f, 0.000123f, 1e10f);
  put("%g %g %g %g", 100000.0f, 1000000.0f, 0.0001f, 0.00001f);
  /* %g's style where rounding moves the exponent: 0.0001f is 9.9999997e-05, 9999.6f rounded to 4 places is 1.000e+04 */
  put("%g %g %.2g %.3g %.4g %g %g", 999999.5f, 9999999.0f, 0.00009999f, 99.99f, 9999.6f, -0.00009999999f, 0.000099999f);
  put("%d", snprintf(small, sizeof small, "%s", "truncated text"));
  put("%s", small);
}

static void strings(void) {
  char a[32] = "hello", b[32];
  put("%d %d %d %d", (int)strlen(a), strcmp(a, "help") < 0, strncmp(a, "help", 3), strcmp(a, a));
  strcpy(b, a); strcat(b, " world");
  put("%s %d", b, (int)strlen(b));
  strncpy(b, "abc", 5);
  put("%s %d %d", b, b[3], b[4]);
  put("%s %s %s", strchr("embedded", 'd'), strrchr("embedded", 'd'), strstr("digital systems", "sys"));
  memset(b, 'x', 4); b[4] = 0;
  put("%s %d", b, memcmp("abc", "abd", 3) < 0);
  memcpy(b, "0123456789", 11);
  memmove(b + 2, b, 6);
  put("%s", b);
  put("%d %d", (int)strspn("aabbc", "ab"), (int)strcspn("hello", "l"));
}

static void conversions(void) {
  char *end;
  put("%d %d %ld", atoi("-77"), atoi("  12abc"), atol("123456"));
  put("%ld %ld %ld", strtol("ff", &end, 16), strtol("-0x1A", &end, 0), strtol("777", &end, 8));
  put("%lu %s", strtoul("4294967295", &end, 10), end);
  put("%d %ld", abs(-5), labs(-100000L));
  div_t d = div(17, 5);
  ldiv_t ld = ldiv(-100000L, 7);
  put("%d %d %ld %ld", d.quot, d.rem, ld.quot, ld.rem);
  put("%.3f %.3f", (double)atof("3.25"), (double)strtod("-1.5e2", &end));
}

static void sorting(void) {
  int v[] = { 5, -2, 9, 0, 3, 3, -7, 12 }, key = 9, *f;
  unsigned i;
  qsort(v, 8, sizeof v[0], cmp);
  for (i = 0; i < 8; i++) p += sprintf(p, "%d,", v[i]);
  *p++ = '|';
  f = bsearch(&key, v, 8, sizeof v[0], cmp);
  put("%d", f ? (int)(f - v) : -1);
}

static void heap(void) {
  char *a = malloc(20), *b = calloc(4, 4);
  int zero = 1, i;
  for (i = 0; i < 16; i++) if (b[i]) zero = 0;
  strcpy(a, "heap");
  a = realloc(a, 40);
  strcat(a, " grown");
  put("%s %d %d", a, zero, a != b);
  free(a); free(b);
  put("%d", malloc(4096) == NULL);
}

static void ctypes(void) {
  const char *s = "aZ5 _!";
  int i;
  for (i = 0; s[i]; i++) p += sprintf(p, "%d%d%d%d%c", !!isalpha(s[i]), !!isdigit(s[i]), !!isspace(s[i]), !!ispunct(s[i]), toupper(s[i]));
  *p++ = '|';
}

static void maths(void) {
  put("%.4f %.4f %.4f %.4f", sqrtf(2.0f), sinf(1.0f), cosf(1.0f), tanf(0.5f));
  put("%.4f %.4f %.4f %.4f", expf(1.0f), logf(10.0f), log10f(1000.0f), powf(2.0f, 10.0f));
  put("%.4f %.4f %.4f %.4f", atan2f(1.0f, 1.0f), asinf(0.5f), acosf(0.5f), atanf(1.0f));
  put("%.1f %.1f %.1f %.1f %.2f", floorf(-2.5f), ceilf(-2.5f), fabsf(-3.0f), roundf(2.5f), fmodf(7.5f, 2.0f));
  put("%.4f %.4f %.4f", sqrt(3.0), exp(2.0), pow(1.5, 3.0));
  put("%.4f %.4f", sinhf(1.0f), coshf(1.0f));
}

static void jumps(void) {
  int r = setjmp(env);
  if (r == 0) deep(depth);
  put("%d", r);
}

int main(void) {
  formats();
  strings();
  conversions();
  sorting();
  heap();
  ctypes();
  maths();
  jumps();
  ANSA = 0;
  TRISA = 0xff00;
  LATA = 0xa5;
  for (;;) { }
}
