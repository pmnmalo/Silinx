// traffic.ino: the traffic example (the FPGA's: a pedestrian crossing) on an Arduino Uno with its shield, an Arduino
// sketch. The cars have green until a pedestrian presses BTN0; then (after at least 5 s of green) yellow 2 s, all red
// 1 s, the pedestrians' green 5 s, their green blinking 3 s (the seconds left to cross on the LCD, 8 to 1), all red 1 s,
// and the cars' green again.
//   LD7 / LD6 / LD5 : the cars' red / yellow / green
//   LD1 / LD0       : the pedestrians' red / green
//   LCD             : the phase on its first row; the seconds left to cross on its second
//   BTN0            : "press to cross": remembered until the pedestrians get their green
//   SW0             : reset
//   SW1             : night mode: the cars' yellow flashes, the pedestrians' lamps are off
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

// the phases, as the FPGA's state diagram's: their names, their lengths (s; CARS at least), their lamps
const char *const NAMES[] = {"Cars: green", "Cars: yellow", "All red", "Walk", "Walk: hurry", "All red", "Night"};
const int LENGTH[] = {5, 2, 1, 5, 3, 1, 0};
const byte LAMPS[] = {0x22, 0x42, 0x82, 0x81, 0x81, 0x82, 0x40};
enum { CARS = 0, WALK = 3, WALK_END = 4, NIGHT = 6 };

int phase = CARS;
unsigned long start;
bool request = false;

void enter(int p) { phase = p; start = millis(); }

void setup() {
  shield();
  enter(CARS);
}

void loop() {
  poll();
  if (pressed(0)) request = true;
  if (sw(0)) { enter(CARS); request = false; }
  else if (sw(1) != (phase == NIGHT)) enter(sw(1) ? NIGHT : CARS);
  unsigned long t = millis() - start;
  if (phase != NIGHT && t >= LENGTH[phase] * 1000UL && (phase != CARS || request)) {
    enter((phase + 1) % 6);
    if (phase == WALK) request = false;
    t = 0;
  }
  bool blink = (t / 250) % 2 == 0;   // (2 Hz: on in each second's first and third quarter)
  byte lamps = LAMPS[phase];
  if (phase == WALK_END && !blink) lamps &= ~0x01;
  if (phase == NIGHT && !blink) lamps = 0;
  leds(lamps);
  lcdRow(0, NAMES[phase]);
  char row[17] = "";
  if (phase == WALK || phase == WALK_END) snprintf(row, sizeof row, "Cross: %d s", (phase == WALK ? 8 : 3) - (int)(t / 1000));
  lcdRow(1, row);
  delay(10);
}
