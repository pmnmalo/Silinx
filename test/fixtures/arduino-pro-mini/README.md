# The Pro Mini's test sketch

`serial.hex` is `serial.ino` built for the Arduino Pro Mini at 5 V and 16 MHz by Arduino's own toolchain (arduino-cli, the
`arduino:avr` core 1.8.8, avr-gcc 7.3.0): a program not made by Silinx, for `test/arduino-pro-mini.test.js`. It holds Arduino's
core, under the LGPL 2.1 or later; its source is https://github.com/arduino/ArduinoCore-avr, tag 1.8.8. To build it again:

    arduino-cli compile -b arduino:avr:pro:cpu=16MHzatmega328 --output-dir out serial
