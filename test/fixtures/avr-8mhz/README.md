# Programs built for an AVR at 16 MHz and at 8 MHz

`delay.c` (avr-libc's `_delay_ms`) and `millis.ino` (Arduino's `millis`), each built for the Arduino Pro Mini at 5 V and 16 MHz (`-16.hex`) and
at 3.3 V and 8 MHz (`-8.hex`) by Arduino's own toolchain (arduino-cli, the `arduino:avr` core 1.8.8, avr-gcc 7.3.0), its core compiled for
each clock: programs not made by Silinx, for `test/avr-clock.test.js`. They hold Arduino's core, under the LGPL 2.1 or later; its source is
https://github.com/arduino/ArduinoCore-avr, tag 1.8.8. To build them again (`delay.c` in a sketch folder with an empty `delay.ino`):

    arduino-cli compile -b arduino:avr:pro:cpu=16MHzatmega328 --output-dir out millis
    arduino-cli compile -b arduino:avr:pro:cpu=8MHzatmega328 --output-dir out millis
