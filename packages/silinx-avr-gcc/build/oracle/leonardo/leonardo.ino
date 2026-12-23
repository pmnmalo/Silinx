// leonardo: what the ATmega32U4 alone has: Serial its own USB, Serial1 its UART, timer 4's PWM (D6, D13), the analog
// inputs of digital pins (A6 to A11), its two LEDs of the USB
volatile unsigned ticks = 0;

ISR(TIMER4_OVF_vect) { ticks++; }

void setup() {
  Serial.begin(9600);
  Serial1.begin(57600);
  analogWrite(6, 40); analogWrite(13, 200); analogWrite(5, 90);
  TIMSK4 |= _BV(TOIE4);
  while (!Serial && millis() < 2000) ;
  if (Serial.dtr()) Serial.println(F("ready"));
}

void loop() {
  if (Serial.available()) Serial1.write(Serial.read());
  if (Serial1.available()) Serial.write(Serial1.read());
  Serial.println(analogRead(A6) + analogRead(A11) + ticks);
  TXLED1; delay(50); TXLED0;
}
