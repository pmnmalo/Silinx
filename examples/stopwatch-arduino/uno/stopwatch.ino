// stopwatch.ino: the stopwatch example (the FPGA's: a stopwatch with lap memory) on an Arduino Uno with its shield, an
// Arduino sketch.
//   LCD  : the time, seconds and hundredths, 00.00 to 99.99 (then 00.00 again), on its first row (a lap's while the laps
//          are recalled); the laps stored, and running or stopped, on its second
//   BTN0 : start / stop (while recalling the laps: back to the running time)
//   BTN1 : lap: the time stored (up to 99 laps); LD0..LD7 count the laps
//   BTN2 : clear (when stopped): the time and the laps
//   BTN3 : recall: the stored laps one after the other (LD0..LD7: the lap's number), then back
//   SW0  : reset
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

bool running = false;
unsigned int base = 0, laps[99];   // base: the hundredths counted before the last start
int count = 0, recall = 0;
unsigned long started;

unsigned int now() { return (base + (running ? (millis() - started) / 10 : 0)) % 10000; }

void setup() { shield(); }

void loop() {
  poll();
  if (sw(0)) { running = false; base = 0; count = 0; recall = 0; }
  if (pressed(0)) {
    if (recall) recall = 0;
    else if (running) { base = now(); running = false; }
    else { started = millis(); running = true; }
  }
  if (pressed(1) && running && count < 99) laps[count++] = now();
  if (pressed(2) && !running) { base = 0; count = 0; recall = 0; }
  if (pressed(3) && count) recall = (recall + 1) % (count + 1);
  unsigned int t = recall ? laps[recall - 1] : now();
  leds(recall ? recall : count);
  char row[17];
  if (recall) snprintf(row, sizeof row, "Lap %02d  %02u.%02u", recall, t / 100, t % 100);
  else snprintf(row, sizeof row, "Time    %02u.%02u", t / 100, t % 100);
  lcdRow(0, row);
  snprintf(row, sizeof row, "Laps %02d  %s", count, running ? "running" : "stopped");
  lcdRow(1, row);
  delay(10);
}
