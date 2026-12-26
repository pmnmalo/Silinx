// The Pro Mini's test sketch (#10121): its board's name, MCUSR as its bootloader leaves it, its analog inputs (A6 and A7 too),
// a PWM output; a letter typed is answered with the next one, 'R' stops the watchdog's feeding.
#include <avr/wdt.h>

#ifndef ARDUINO_AVR_PRO
#error "not a Pro Mini"
#endif

void setup() {
  Serial.begin(9600);
  Serial.print("Pro Mini ");
  Serial.println(MCUSR);
  for (int pin = A0; pin <= A7; pin++) { Serial.print(analogRead(pin)); Serial.print(' '); }
  Serial.println();
  analogWrite(9, 100);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH);
}

void loop() {
  if (!Serial.available()) return;
  int c = Serial.read();
  if (c == 'R') { wdt_enable(WDTO_15MS); for (;;) {} }
  Serial.write(c + 1);
}
