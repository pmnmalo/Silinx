In short:

- **CircuitPython on the Raspberry Pi Pico 2 starts about seven times faster on the bench**, and in the grading, where a right
  program could run out of its time on a slow computer.

In detail:

- **The Pico 2's timer read quickly (#11873):** its raw count, which CircuitPython's start reads over and over, is worked out from
  the cycles run, with no other peripheral told the time at each read. The program's instructions, times and results are the same.
