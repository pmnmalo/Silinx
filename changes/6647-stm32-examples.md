In short:

- The STM32 boards have their six examples, in C: blinky, traffic, stopwatch, clock, lock and uart on the Nucleo-F401RE
  and on the Blue Pill.

In detail:

- **The STM32 boards' examples (#6647, phase 6):** `blinky-nucleo` … `uart-nucleo` and `blinky-bluepill` …
  `uart-bluepill`, the FPGA examples' designs in C on the Pico's shield (LD0..LD7, BTN0..BTN3, SW0..SW3, the LCD 16x2).
  - `scripts/stm32-examples.mjs` makes them. Both boards share the same `main.c` (`scripts/stm32-examples/<name>.c`)
    and the shield's functions (`shield.c`: SysTick's milliseconds with the core asleep in WFI, the LCD's HD44780 in
    4-bit mode, the buttons' presses, the serial port received by its interrupt). Each board has its own pins, USART
    and clock in `board.c`.
  - Each `.hex` comes with its example, built by clang.
  - uart runs on the board's USB serial terminal: the Nucleo's ST-Link virtual COM port (USART2), or a USB-serial
    adapter on the Blue Pill's USART1 (core/system-doc.js `usbUart`, core/system-usb-serial.js).
- **A circuit's echo is no short circuit (#6647):** a circuit sends a pin's level back to the part that drives it, a few
  microseconds later. An STM32 node took that echo as a short circuit when the part had changed the pin since, as an
  LCD's E pulse does. A level the part drove in the last 50 µs is now its own echo; a real short is still said, by the
  part and by the circuit (silinx-cortexm's Stm32Node).
- **The starter waits asleep:** a new STM32 project's starter waits in WFI (`__WFI()`) rather than in a busy loop: on
  the board as in the emulator, which then runs it about 140 times faster.
- **Their tests (#6647):** processor-examples-stm32: the files are what the generator makes, each `.hex` is clang's
  build with no warning, each example is checked and run (its LEDs, its LCD, its terminal, with no warning), and uart
  echoes its stimulus. system-sim-stm32: the echo regression. The docs are updated.
