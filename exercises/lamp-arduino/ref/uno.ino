// uno.ino: the exercise's solution. Its button is on D2 (1 while it is pressed), the lamp is the board's LED (D13).
const int BUTTON = 2, LAMP = LED_BUILTIN;
bool on = false, held = false;

void setup() {
  pinMode(BUTTON, INPUT);
  pinMode(LAMP, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  bool pressed = digitalRead(BUTTON);
  if (pressed && !held) {
    on = !on;
    digitalWrite(LAMP, on);
    Serial.println(on ? "ON" : "OFF");
  }
  held = pressed;
  if (Serial.available() && Serial.read() == '?') Serial.println(on ? "the lamp is on" : "the lamp is off");
  delay(10);
}
