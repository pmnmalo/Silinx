In detail:

- **One firmware build for the processor boards built by clang (#11032):** the STM32's, the Arduino Uno R4's, the Raspberry
  Pi Pico's and the ESP32-C3's were near copies; `core/clang-device-build.js` builds them, each board's module saying only what is
  its own. On the local server, `server/device-build.js` gathers a program's sources and keeps what its build made, for these, the
  MSP430's and the PIC16's. No change of behaviour.
