/* @silinx/xc16's oracle (#7812): structures copied, set and cleared a piece at a time (gcc's move_by_pieces and
   store_by_pieces, which crashed the compiler before patch 09): assigned, passed and returned by value, set from
   constants, cleared, of even and odd sizes. The LEDs (RA0..RA7) show a byte of each result in turn, every 10 ms. */
#include <xc.h>
#include <stdint.h>

__asm__(".section __FWDT.sec, code\n\t.pword 0xFFFF9F\n\t.section __FICD.sec, code\n\t.pword 0xFFFFDF\n\t.text");

struct number { int16_t class; uint16_t sign; int16_t exp; union { uint32_t whole; uint16_t half[2]; } fraction; };
struct three { uint8_t a, b, c; };
struct seven { uint8_t x[7]; };

volatile uint8_t seed = 3;
struct number one, two;
struct three small;
struct seven odd;
uint8_t results[10];

static void show(uint8_t x) {
  LATA = x;
  while (!(IFS0 & (1u << T1IF_BIT))) { }
  IFS0 &= ~(1u << T1IF_BIT);
}

static struct number *copy_sign(struct number *to, const struct number *a, const struct number *b) {
  *to = *a;
  to->sign = a->sign & b->sign;
  return to;
}

static struct three swap(struct three t) {
  struct three r = { t.c, t.b, t.a };
  return r;
}

int main(void) {
  unsigned int i;
  struct number n = { 1, 1, 5, { 0x12345678UL } }, m;
  struct seven s = { { 9, 8, 7, 6, 5, 4, 3 } };
  ANSA = 0;
  TRISA = 0xff00;
  PR1 = 2499;
  TMR1 = 0;
  T1CON = 0x8010;
  n.exp += seed;
  two = n;
  two.sign = 0;
  copy_sign(&one, &n, &two);
  m = one;
  results[0] = (uint8_t)m.exp;
  results[1] = (uint8_t)(m.fraction.half[1] >> 4);
  results[2] = (uint8_t)(0x40 + m.sign);
  small.a = seed; small.b = 0x21; small.c = 0x42;
  small = swap(small);
  results[3] = small.a;
  results[4] = small.c;
  odd = s;
  odd.x[6] += seed;
  results[5] = odd.x[0];
  results[6] = odd.x[6];
  s = (struct seven){ { 0 } };
  results[7] = (uint8_t)(0x30 + s.x[3] + s.x[6]);
  n = (struct number){ 0 };
  results[8] = (uint8_t)(0x50 + n.exp + n.fraction.whole);
  results[9] = (uint8_t)(one.fraction.whole);
  for (;;) for (i = 0; i < sizeof results; i++) show(results[i]);
}
