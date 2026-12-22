In detail:

- **The ESP32-C3 in Silinx's RISC-V emulator (#9232, phase 2):** its pins, two UARTs, system timer, interrupt matrix,
  clocks and watchdogs, from Espressif's manual, behind the bench's device contract (`core/bench-sim-esp32c3.js`) with
  its fidelity notes. It is for the ESP32-C3's programs in C: no board uses it yet, the ESP32-C3 stays in MicroPython,
  and nothing changes in the interface. Not compared with a real board.
