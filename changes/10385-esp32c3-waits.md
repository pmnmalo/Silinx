In short:

- **An ESP32-C3's program in C runs faster on the bench**, most of all one that waits (`sleep_ms`), so that its grading no
  longer ends at its time limit on a slow computer.

In detail:

- **The busy waits of an ESP32-C3's C (#10385):** a delay's loop on the system timer, or one that waits for a pin or for a
  UART, is passed to its end, or to the next event, with the same registers, memory, pins and times as if each of its
  turns had run. 750 ms of the starter's blink run some 11 thousand instructions, not 104 million.
