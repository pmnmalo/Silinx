In short:

- The FPGA examples' designs on the ESP32 DevKitC: blinky-esp32, traffic-esp32, stopwatch-esp32, clock-esp32 and
  lock-esp32, in MicroPython, on a shield with LEDs, buttons, switches and an LCD (#5874).

In detail:

- **The ESP32's examples (#5874):** the Pico's programs on the ESP32's shield (#5898): LD0..LD7, BTN0..BTN3 (its
  input-only GPIO34..39, each with a pull-down on the shield), SW0..SW3 and an HD44780 16x2 LCD in 4-bit mode. No
  uart-esp32 yet: the ESP32's MicroPython reads no console (#5884). Each is checked and emulated by
  `test/processor-examples-esp32.test.js` (its LEDs, its LCD, no warning).
