// millis(), Arduino's: D2 toggled every 20 ms, by timer 0 as the core sets it for F_CPU
unsigned long last = 0;

void setup() {
  pinMode(2, OUTPUT);
}

void loop() {
  if (millis() - last >= 20) {
    last += 20;
    digitalWrite(2, !digitalRead(2));
  }
}
