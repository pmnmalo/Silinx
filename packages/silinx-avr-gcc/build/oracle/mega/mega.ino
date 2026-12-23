// mega: what the ATmega2560 alone has: four UARTs, timers 3, 4 and 5 (their third outputs too), A8 to A15, port L's
// registers, and a program past 128 KB, called through a pointer (EICALL) and read there (ELPM)
#include <avr/pgmspace.h>

#define PAD(n) __attribute__((used, naked, section(".fini7"))) void pad##n() { asm volatile(".space 30000"); }
PAD(1) PAD(2) PAD(3) PAD(4) PAD(5)
__attribute__((noinline, section(".fini1"))) int beyond(int x) { return x * 3 + 1; }
__attribute__((used, naked, section(".fini1"))) void beyondText() { asm volatile(".global far_text\nfar_text: .asciz \"far text!\"\n.balign 2"); }
extern const char far_text[];
int (*volatile through)(int) = beyond;
volatile unsigned captures = 0;

ISR(TIMER5_COMPC_vect) { captures++; }

void setup() {
  Serial.begin(115200); Serial1.begin(9600); Serial2.begin(19200); Serial3.begin(38400);
  for (uint8_t p = 44; p <= 46; p++) analogWrite(p, 4 * p);
  analogWrite(3, 10); analogWrite(8, 20);
  TIMSK5 |= _BV(OCIE5C);
  DDRL |= _BV(7);
}

void loop() {
  PORTL ^= _BV(7);
  Serial1.println(through(analogRead(A15)));
  Serial2.println(captures);
  for (uint_farptr_t a = pgm_get_far_address(far_text); char c = pgm_read_byte_far(a); a++) Serial3.write(c);
  while (Serial1.available()) Serial.write(Serial1.read());
}
