struct Step { byte lamps; unsigned int ms; };
// bits: green, yellow, red, walk on pins 2 to 5
const Step TABLE[] = { { 0b0001, 5000 }, { 0b0010, 2000 }, { 0b0100, 1000 }, { 0b1100, 4000 }, { 0b0100, 1000 } };
const byte STEPS = sizeof(TABLE) / sizeof(TABLE[0]);
byte step = 0;
unsigned long next = 0;
volatile bool request = false;

void show(byte bits) {
  for (byte k = 0; k < 4; k++) digitalWrite(2 + k, bitRead(bits, k));
}

void setup() {
  DDRD |= 0x3C;
  pinMode(7, INPUT_PULLUP);
  show(TABLE[0].lamps);
  next = TABLE[0].ms;
}

void loop() {
  request |= !digitalRead(7);
  if ((long)(millis() - next) < 0) return;
  if (step == 0 && !request) return;
  if (++step >= STEPS) { step = 0; request = false; }
  show(TABLE[step].lamps);
  next = millis() + TABLE[step].ms;
}
