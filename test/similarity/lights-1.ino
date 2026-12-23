// Traffic lights with a pedestrians' button: a state and the time it started
const int RED = 4, YELLOW = 3, GREEN = 2, WALK = 5, BUTTON = 7;
enum State { CARS, SLOW, STOP, PEOPLE };
State state = CARS;
unsigned long since = 0;
bool asked = false;

void setup() {
  pinMode(RED, OUTPUT);
  pinMode(YELLOW, OUTPUT);
  pinMode(GREEN, OUTPUT);
  pinMode(WALK, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);
}

void go(State s) {
  state = s;
  since = millis();
}

void loop() {
  if (digitalRead(BUTTON) == LOW) asked = true;
  unsigned long t = millis() - since;
  switch (state) {
    case CARS:
      if (asked && t > 5000) go(SLOW);
      break;
    case SLOW:
      if (t > 2000) go(STOP);
      break;
    case STOP:
      if (t > 1000) go(asked ? PEOPLE : CARS);
      break;
    case PEOPLE:
      asked = false;
      if (t > 4000) go(STOP);
      break;
  }
  digitalWrite(GREEN, state == CARS);
  digitalWrite(YELLOW, state == SLOW);
  digitalWrite(RED, state == STOP || state == PEOPLE);
  digitalWrite(WALK, state == PEOPLE);
}
