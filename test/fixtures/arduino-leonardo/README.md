# The Leonardo's test sketch

`serial.hex` is `serial.ino` built for the Arduino Leonardo by Arduino's own toolchain (arduino-cli, the `arduino:avr` core
1.8.8, avr-gcc 7.3.0): a program not made by Silinx, whose USB code (Arduino's `USBCore.cpp` and `CDC.cpp`) is what
`test/arduino-leonardo.test.js` runs the ATmega32U4's USB controller against. It holds Arduino's core, under the LGPL 2.1 or
later; its source is https://github.com/arduino/ArduinoCore-avr, tag 1.8.8. To build it again:

    arduino-cli compile -b arduino:avr:leonardo --output-dir out serial
