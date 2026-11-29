// uart.ino: the uart example (the FPGA's: serial communication with a terminal) on an Arduino Uno with its shield, an
// Arduino sketch, on its USB serial port (Serial, 9600 baud): each character received is sent back (an echo), and shown.
//   terminal : what you type comes back
//   LCD      : the characters received, counted in hexadecimal (00 to FF and again), and the last one
//   LD7..LD0 : the last character received, in binary
//   BTN0     : sends the message "Hello from Silinx!" and a line's end (CR LF)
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

byte count = 0;
int last = -1;

void setup() {
  shield();
  Serial.begin(9600);
}

void loop() {
  poll();
  if (pressed(0)) Serial.println("Hello from Silinx!");
  while (Serial.available()) {
    last = Serial.read();
    Serial.write(last);
    count++;
  }
  leds(last < 0 ? 0 : last);
  char row[17];
  snprintf(row, sizeof row, "Received %02X", count);
  lcdRow(0, row);
  if (last < 0) lcdRow(1, "Last -");
  else if (last >= 32 && last < 127) { snprintf(row, sizeof row, "Last '%c'", last); lcdRow(1, row); }
  else { snprintf(row, sizeof row, "Last '\\x%02x'", last); lcdRow(1, row); }
  delay(10);
}
