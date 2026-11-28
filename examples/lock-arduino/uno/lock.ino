// lock.ino: the lock example (the FPGA's: a combination lock) on an Arduino Uno with its shield, an Arduino sketch.
// The code is 2 0 2 6: set a digit on the switches, press Enter, the next digit, Enter... The four digits right open the
// lock; a wrong one locks it for a penalty (3 s, then 6 s: the seconds left on the LCD), and the third wrong one sounds
// the alarm until reset.
//   SW3..SW0        : the digit, in binary
//   BTN0            : Enter: the digit typed
//   BTN1            : Clear: the code started again (and the lock closed)
//   BTN2            : reset
//   LD0 / LD1 / LD2 : open / alarm / locked out
//   LD7..LD4        : the digit
//   LCD             : the digits typed on its first row; the digit, Open, the seconds of a lock-out or ALARM on its second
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

const int CODE[4] = {2, 0, 2, 6};
enum State { TYPING, OPEN, LOCKED, ALARM };
State state = TYPING;
int typed[4], ntyped = 0, right = 0, fails = 0;
unsigned long until;

void again() { ntyped = 0; right = 0; state = TYPING; }

void setup() { shield(); }

void loop() {
  poll();
  int digit = sw(0) | sw(1) << 1 | sw(2) << 2 | sw(3) << 3;
  if (pressed(2)) { again(); fails = 0; }
  else if (state == LOCKED && (long)(millis() - until) >= 0) again();
  else if ((state == TYPING || state == OPEN) && pressed(1)) again();
  else if (state == TYPING && pressed(0)) {
    typed[ntyped++] = digit;
    if (digit == CODE[right]) {
      if (++right == 4) { state = OPEN; fails = 0; }
    } else if (++fails == 3) state = ALARM;
    else { state = LOCKED; until = millis() + 3000UL * fails; }
  }
  leds(digit << 4 | (state == OPEN) | (state == ALARM) << 1 | (state == LOCKED || state == ALARM) << 2);
  char row[17] = "Code";
  for (int i = 0; i < 4; i++) { int n = strlen(row); row[n] = ' '; row[n + 1] = i < ntyped ? '0' + typed[i] : '_'; row[n + 2] = 0; }
  lcdRow(0, row);
  if (state == OPEN) lcdRow(1, "Open");
  else if (state == LOCKED) { snprintf(row, sizeof row, "Wait %d s", (int)((until - millis() + 999) / 1000)); lcdRow(1, row); }
  else if (state == ALARM) lcdRow(1, "ALARM");
  else { snprintf(row, sizeof row, "Digit %d", digit); lcdRow(1, row); }
  delay(10);
}
