// clock.ino: the clock example (the FPGA's: a digital clock set with the buttons) on an Arduino Uno with its shield, an
// Arduino sketch.
//   LCD     : hours and minutes, HH:MM (the colon blinks every second), on its first row; what it shows on its second
//   BTN3    : hours + 1
//   BTN2    : minutes + 1
//   BTN1    : seconds to 0 (press it when the minute changes on another clock: synchronised)
//   BTN0    : minutes and seconds (MM:SS) instead of hours and minutes, and back
//   SW0     : reset (00:00)
//   SW1     : 12-hour display (1:00 to 12:59; LD6 lit after noon); 24-hour when off
//   LD5-LD0 : the seconds, in binary; LD7 blinks with the seconds
// the shield (shield/shield.circ.json): LD0..LD7 on a 74HC595's QA..QH (its SER on D11, SRCLK on D13, RCLK on D10),
// BTN0..BTN3 on D2..D5 (1 while pressed), SW0..SW3 on A0..A3 (1 when on), the LCD 16x2 on D6 (RS), D7 (E), D8, D9, D12
// and A4 (D4..D7), its RW on GND
const int SER = 11, SRCLK = 13, RCLK = 10;
const int BTN[4] = {2, 3, 4, 5}, SW[4] = {A0, A1, A2, A3};
const int LCD_RS = 6, LCD_E = 7, LCD_D[4] = {8, 9, 12, A4};

void leds(byte v) {
  shiftOut(SER, SRCLK, MSBFIRST, v);   // (QH first: QA, LD0, the lowest bit)
  digitalWrite(RCLK, HIGH);
  digitalWrite(RCLK, LOW);
}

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

int h = 0, m = 0, s = 0;
bool mmss = false;
unsigned long tick;

void setup() {
  shield();
  tick = millis();
}

void loop() {
  poll();
  if (sw(0)) { h = m = s = 0; tick = millis(); }
  if (pressed(3)) h = (h + 1) % 24;
  if (pressed(2)) m = (m + 1) % 60;
  if (pressed(1)) { s = 0; tick = millis(); }
  if (pressed(0)) mmss = !mmss;
  while (millis() - tick >= 1000) {
    tick += 1000;
    if (++s == 60) { s = 0; if (++m == 60) { m = 0; h = (h + 1) % 24; } }
  }
  bool first = millis() - tick < 500;
  int hh = sw(1) ? (h % 12 ? h % 12 : 12) : h;
  leds(s | (sw(1) && h >= 12 ? 0x40 : 0) | (first ? 0x80 : 0));
  char row[17];
  snprintf(row, sizeof row, "     %02d%c%02d", mmss ? m : hh, first ? ':' : ' ', mmss ? s : m);
  lcdRow(0, row);
  lcdRow(1, mmss ? "Minutes:seconds" : sw(1) ? (h >= 12 ? "12-hour PM" : "12-hour AM") : "24-hour");
  delay(10);
}
