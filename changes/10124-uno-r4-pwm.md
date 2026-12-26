In short:

- **PWM on the Arduino Uno R4 Minima and WiFi:** their programs' GPT timers run on the bench, their outputs on every header pin
  but A0 to A3.

In detail:

- **The Uno R4s' GPT timers and PWM (#10124):** the RA4M1's eight general PWM timers, by its hardware manual: periods, duties,
  saw and triangle waves, one-shot pulses, buffers and interrupts. `ra4m1.h` has their registers (`R_GPT0` to `R_GPT7`), their bits
  and their events. What each header pin can do marks its PWM as run. A program that asks for the input capture, the dead
  time or a start by a pin is told that it is not simulated.
