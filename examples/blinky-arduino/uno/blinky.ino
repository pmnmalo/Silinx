// blinky.ino: the blinky example (the FPGA's: a knight rider and its steps counted in decimal) on an Arduino Uno with
// its shield, an Arduino sketch.
//   LD0..LD7  : a knight rider (one LED going to and fro), or (SW1) the steps in binary; SW3 inverts them
//   own LED   : the Uno's L, on, off at each step
//   LCD       : the mode on its first row; the steps counted in decimal, 0000 to 9999, and the speed on its second
//   BTN1/BTN0 : faster / slower (8 speeds, 80 / 2^speed steps a second, from 80 to 0.6; 5, 2.5 a second, at the start)
//   SW0       : reset (the steps 0000, the knight at LD0)
//   SW2       : pause
// the shield (bench/bench.circ.json): LD0..LD7 on a 74HC595's QA..QH (its SER on D11, SRCLK on D13, RCLK on D10),
// BTN0..BTN3 on D2..D5 (1 while pressed), SW0..SW3 on A0..A3 (1 when on), the LCD 16x2 on D6 (RS), D7 (E), D8, D9, D12
// and A4 (D4..D7), its RW on GND
const int SER = 11, SRCLK = 13, RCLK = 10;
const int BTN[4] = {2, 3, 4, 5}, SW[4] = {A0, A1, A2, A3};
const int LCD_RS = 6, LCD_E = 7, LCD_D[4] = {8, 9, 12, A4};

void leds(byte v) {
  digitalWrite(SRCLK, LOW);
  shiftOut(SER, SRCLK, MSBFIRST, v);   // (QH first: QA, LD0, the lowest bit)
  digitalWrite(RCLK, HIGH);
  digitalWrite(RCLK, LOW);
}

// the Uno's own LED, L, is on SRCLK's pin, D13: held at its level after leds() (the edge shifts the 74HC595, not its
// outputs; the next leds() writes all 8)
void ownLed(bool on) { digitalWrite(SRCLK, on); }

bool sw(int i) { return digitalRead(SW[i]); }

// each button's press, once: pressed(i) after poll()
bool held[4], pressedNow[4];
void poll() {
  for (int i = 0; i < 4; i++) {
    bool b = digitalRead(BTN[i]);
    pressedNow[i] = b && !held[i];
    held[i] = b;
  }
}
bool pressed(int i) { return pressedNow[i]; }

// an HD44780 in 4-bit mode, written only; lcdRow() rewrites a row when its text changes
char shown[2][17];
void lcdNibble(byte v, bool rs) {
  digitalWrite(LCD_RS, rs);
  for (int i = 0; i < 4; i++) digitalWrite(LCD_D[i], (v >> i) & 1);
  digitalWrite(LCD_E, HIGH);
  digitalWrite(LCD_E, LOW);
}
void lcdCmd(byte c, bool rs = false) {
  lcdNibble(c >> 4, rs);
  lcdNibble(c & 15, rs);
  delayMicroseconds(50);
}
void lcdRow(int r, const char *s) {
  char line[17];
  snprintf(line, sizeof line, "%-16s", s);
  if (!strcmp(line, shown[r])) return;
  strcpy(shown[r], line);
  lcdCmd(0x80 | (0x40 * r));
  for (int i = 0; i < 16; i++) lcdCmd(line[i], true);
}

void shield() {
  pinMode(SER, OUTPUT); pinMode(SRCLK, OUTPUT); pinMode(RCLK, OUTPUT);
  for (int i = 0; i < 4; i++) { pinMode(BTN[i], INPUT); pinMode(SW[i], INPUT); pinMode(LCD_D[i], OUTPUT); }
  pinMode(LCD_RS, OUTPUT); pinMode(LCD_E, OUTPUT);
  delay(20);
  const byte wake[4] = {3, 3, 3, 2}, start[4] = {0x28, 0x0C, 0x06, 0x01};   // (8-bit thrice, then 4-bit; its mode, on, entry, clear)
  for (int i = 0; i < 4; i++) { lcdNibble(wake[i], false); delay(5); }
  for (int i = 0; i < 4; i++) lcdCmd(start[i]);
  delay(2);
  leds(0);
}

int pos = 0, way = 1, steps = 0, speed = 5;
unsigned long last;

void setup() {
  shield();
  last = millis();
}

void loop() {
  poll();
  if (pressed(1) && speed > 0) speed--;
  if (pressed(0) && speed < 7) speed++;
  if (sw(0)) {
    pos = 0; way = 1; steps = 0;
  } else if (!sw(2) && millis() - last >= (1000UL << speed) / 80) {
    last = millis();
    steps = (steps + 1) % 10000;
    if (pos + way < 0 || pos + way > 7) way = -way;
    pos += way;
  }
  byte v = sw(1) ? steps & 0xFF : 1 << pos;
  leds(sw(3) ? ~v : v);
  ownLed(steps & 1);
  char row[17];
  lcdRow(0, sw(1) ? "Binary counter" : "Knight rider");
  snprintf(row, sizeof row, "Steps %04d  sp %d", steps, speed);
  lcdRow(1, row);
  delay(10);
}
