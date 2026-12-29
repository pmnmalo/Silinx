/* Arithmetic with no floating-point unit: float, double and 64-bit integers, by libgcc; the square root and the sine, by
   libm. The results are left in memory, each compared by the test with JavaScript's own. */
#include <math.h>
#include <stdint.h>

#define N 8
const volatile double in[N] = { 1.0, -2.5, 3.141592653589793, 1e10, 1.0e-10, 123456789.125, -0.1, 7.0 };
volatile double sum[N][N], difference[N][N], product[N][N], quotient[N][N], root[N], sine[N];
volatile float narrow[N], ratio[N][N];
volatile int32_t whole[N], order[N][N];
const volatile int64_t big[4] = { 1234567890123456789LL, -987654321LL, 77LL, -5000000000LL };
volatile int64_t times[4][4], over[4][4], rest[4][4], down[4];
volatile uint32_t done;

int main(void) {
  for (int i = 0; i < N; i++) {
    double a = in[i];
    root[i] = sqrt(fabs(a));
    sine[i] = sin(a);
    narrow[i] = (float)a;
    whole[i] = fabs(a) < 2e9 ? (int32_t)a : -1;
    for (int j = 0; j < N; j++) {
      double b = in[j];
      sum[i][j] = a + b;
      difference[i][j] = a - b;
      product[i][j] = a * b;
      quotient[i][j] = a / b;
      ratio[i][j] = (float)a / (float)b;
      order[i][j] = (a < b) - (a > b);
    }
  }
  for (int i = 0; i < 4; i++) {
    down[i] = big[i] >> 7;
    for (int j = 0; j < 4; j++) {
      times[i][j] = (int64_t)((uint64_t)big[i] * (uint64_t)big[j]);
      over[i][j] = big[i] / big[j];
      rest[i][j] = big[i] % big[j];
    }
  }
  done = 0x600d;
  return 0;
}
