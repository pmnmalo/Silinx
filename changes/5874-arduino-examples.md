In short:

- The FPGA examples' designs on the Arduino Uno: blinky-arduino, traffic-arduino, stopwatch-arduino, clock-arduino and
  lock-arduino, Arduino sketches on a shield with LEDs, buttons, switches and an LCD (#5874).

In detail:

- **The Arduino's examples (#5874):** the FPGA examples' designs as Arduino sketches (`uno/<name>.ino`, each with the
  `.hex` arduino-cli made of it) on the Uno's shield (#5898): LD0..LD7 on a 74HC595 shift register (the Uno has too few
  pins for them all), BTN0..BTN3 with pull-downs on the shield, SW0..SW3 and an HD44780 16x2 LCD in 4-bit mode. No
  uart-arduino yet: the Uno's Serial alone has no terminal (#5885). Each is checked and emulated by
  `test/processor-examples-arduino.test.js` (its LEDs, its LCD, no warning), and compiled by Compile Firmware with no
  warning when arduino-cli is installed.
