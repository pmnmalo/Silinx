In short:

- **A MicroPython device's own modules take their time on the bench:** on an ESP32, an ESP8266, an nRF52840, a micro:bit or a
  behavioural Pico 2, each line of a module your program imports from the device's folder takes 1 µs, as the program's lines do.
  A project with modules of its own runs a little later in the simulation's time than before.

In detail:

- **An imported module's lines timed (#10772):** they took no time, so a module's SPI driver called twice in one line of the
  program raised and lowered SS at the same moment, the FPGA saw one transaction, and the second value read was wrong. Each line of
  the device's own `.py` files takes 1 µs now, a `while` loop's each check of its condition, and a Timer's callback due meanwhile
  runs. MicroPython's own modules still take none, and the debugger still stops in the program alone.
