In short:

- **MicroPython 1.29.0 on the Pico boards:** a program in MicroPython on the Raspberry Pi Pico and the Pico 2 runs on
  MicroPython 1.29.0 (1.24.1 before). A number with decimals is printed so that it reads back as the same number:
  `1 / 3` prints 0.33333334 (0.3333333 before).

In detail:

- **MicroPython 1.29.0 (#11271):** the RP2040's and the RP2350's firmware of 2026-08-24, their SHA-256 pinned. Its
  start takes as long as before in the emulator (14 ms on the Pico, 27 ms on the Pico 2). The two files are copies of
  micropython.org's, unchanged, in a release of Silinx's repository (`micropython-pico-v1.29.0`), where Silinx and its
  tests take them from; the licence's text and the notices are those of 1.29.0. A program debugged or with its variables
  in the waves can take some µs more than without (1.2 µs after a stop, 20 µs a turn watched, as measured); one run
  plainly has its own times.
