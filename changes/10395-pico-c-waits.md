In short:

- **A Raspberry Pi Pico's program in C runs faster on the bench and in its grading**, most of all one that waits
  (`sleep_ms`) or looks at a pin again and again.

In detail:

- **The busy waits of a Raspberry Pi Pico's C (#10395):** a delay's loop on the timer, or one that waits for a pin, a
  variable an interrupt changes or a UART, is passed to its end, or to the next event, with the same registers, flags,
  memory, pins and times as if each of its turns had run, as the ESP32-C3's are (#10385). 750 ms of the starter's blink run
  some 4 thousand instructions, not 44 million. Its call stack is kept only while it is debugged.
