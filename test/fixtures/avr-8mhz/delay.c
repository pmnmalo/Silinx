// _delay_ms, avr-libc's: D2 toggled every 10 ms, by loops counted for F_CPU
#include <avr/io.h>
#include <util/delay.h>

int main(void) {
  DDRD |= _BV(DDD2);
  for (;;) {
    PORTD ^= _BV(PORTD2);
    _delay_ms(10);
  }
}
