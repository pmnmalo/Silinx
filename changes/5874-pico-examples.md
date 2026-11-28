In short:

- The FPGA examples' designs on the Raspberry Pi Pico: blinky-pico, traffic-pico, stopwatch-pico, clock-pico, lock-pico
  and uart-pico, in MicroPython, on a shield with LEDs, buttons, switches and an LCD (#5874).

In detail:

- **The Pico's examples (#5874):** the FPGA examples' designs, the same names and behaviour, in MicroPython on a shield
  (#5898): LD0..LD7, BTN0..BTN3, SW0..SW3 and an HD44780 16x2 LCD in 4-bit mode (its driver in each program); uart-pico
  on the Pico's console, its Simulation Properties' stimulus file typing a line and pressing BTN0. Each is checked and
  emulated by `test/processor-examples-pico.test.js` (its LEDs, its LCD, no warning). uart-pico is now the Pico's Board
  example; the System example of before is uart-fpga-pico (#5894).
- **The browser edition keeps a System's Simulation and Emulation Properties (#6077):** normalizeProjectJson dropped
  silinx.json's `system` on an import or a copy.
