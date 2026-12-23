#define G 2
#define Y 3
#define R 4
#define W 5
#define B 7

void lamps(int g, int y, int r, int w) {
  digitalWrite(G, g);
  digitalWrite(Y, y);
  digitalWrite(R, r);
  digitalWrite(W, w);
}

void setup() {
  for (int p = G; p <= W; p++) pinMode(p, OUTPUT);
  pinMode(B, INPUT_PULLUP);
  lamps(HIGH, LOW, LOW, LOW);
}

/* the whole cycle, one step after another, whenever somebody presses the button */
void loop() {
  while (digitalRead(B)) { }
  delay(500);
  lamps(LOW, HIGH, LOW, LOW);
  delay(2000);
  lamps(LOW, LOW, HIGH, LOW);
  delay(1000);
  lamps(LOW, LOW, HIGH, HIGH);
  delay(4000);
  for (int i = 0; i < 6; i++) {
    lamps(LOW, LOW, HIGH, i % 2);
    delay(250);
  }
  lamps(LOW, LOW, HIGH, LOW);
  delay(1000);
  lamps(HIGH, LOW, LOW, LOW);
  delay(5000);
}
