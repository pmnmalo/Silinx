In short:

- The ESP32-C3 around its core: its pins, UARTs, system timer, interrupt matrix, clocks and watchdogs, and the chip as a
  node of a bench.

In detail:

- **The chip (#9232, phase 2):** `Esp32c3` (`src/esp32c3.js`): its memories, its time in picoseconds from the CPU's clock,
  its peripherals' events each at its own time, an image's segments loaded, its resets with their causes. Its peripherals
  are a module each: `src/esp32c3-intmtx.js`, `src/esp32c3-systimer.js`, `src/esp32c3-gpio.js`, `src/esp32c3-uart.js`,
  `src/esp32c3-system.js` (the clocks, the resets), `src/esp32c3-watchdogs.js`; those it does not model read 0, said once.
- **The node (#9232):** `Esp32c3Node` (`src/esp32c3-node.js`): `run(t1, inputEvents)`, a pin's value, its messages.
- **The bus and the interrupts:** a memory or an alias for aligned words only (`words`); an interrupt controller's
  `claim(code)`, called when the core takes an interrupt.
