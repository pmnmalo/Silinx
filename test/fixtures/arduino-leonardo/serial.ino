// The Leonardo's test sketch (#10121): its USB's Serial, its Serial1, its analog inputs and its PWM outputs; a letter
// typed is answered with the next one, 'R' stops the watchdog's feeding.
#include <avr/wdt.h>

const int ANALOG[] = {A0, A1, A2, A3, A4, A5, A6, A7, A8, A9, A10, A11};
const int PWM[][2] = {{3, 128}, {5, 10}, {6, 200}, {9, 100}, {10, 50}, {11, 30}, {13, 64}};

void setup() {
  Serial.begin(9600);
  Serial1.begin(9600);
  while (!Serial) {}
  Serial.println("Leonardo");
  Serial1.println("one");
  for (int pin : ANALOG) { Serial.print(analogRead(pin)); Serial.print(' '); }
  Serial.println();
  for (int i = 0; i < 20; i++) Serial.print("0123456789");
  Serial.println();
  for (auto &p : PWM) analogWrite(p[0], p[1]);
}

void loop() {
  if (!Serial.available()) return;
  int c = Serial.read();
  if (c == 'R') { wdt_enable(WDTO_15MS); for (;;) {} }
  Serial.write(c + 1);
}
