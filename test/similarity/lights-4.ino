int greenPin = 2;
int yellowPin = 3;
int redPin = 4;
int walkPin = 5;
int buttonPin = 7;

int seconds = 0;
bool crossing = false;
unsigned long lastSecond;

void setup() {
  Serial.begin(9600);
  pinMode(greenPin, OUTPUT); pinMode(yellowPin, OUTPUT); pinMode(redPin, OUTPUT); pinMode(walkPin, OUTPUT);
  pinMode(buttonPin, INPUT_PULLUP);
  lastSecond = millis();
}

void loop() {
  int pressed = !digitalRead(buttonPin);
  if (pressed && !crossing && seconds >= 5) {
    crossing = true;
    seconds = 0;
    Serial.println("crossing");
  }
  if (millis() - lastSecond >= 1000) {
    lastSecond += 1000;
    seconds++;
  }
  if (crossing) {
    bool walking = seconds >= 3 && seconds < 7;
    digitalWrite(greenPin, LOW);
    digitalWrite(yellowPin, seconds < 2 ? HIGH : LOW);
    digitalWrite(redPin, seconds < 2 ? LOW : HIGH);
    digitalWrite(walkPin, walking ? HIGH : LOW);
    if (seconds >= 8) { crossing = false; seconds = 0; }
  } else {
    digitalWrite(greenPin, HIGH);
    digitalWrite(yellowPin, LOW);
    digitalWrite(redPin, LOW);
    digitalWrite(walkPin, LOW);
  }
}
