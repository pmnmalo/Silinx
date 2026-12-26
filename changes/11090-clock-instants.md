In short:

- **Clock source and oscilloscope:** on a slow computer the oscilloscope reads the clock's own frequency; it read a lower one.

In detail:

- **Try it's clock sources on a slow computer (#11090):** in a circuit that keeps time (an oscilloscope, an analog part, a sensor
  that measures time) a clock source flips at its own instants of the simulated time, not when the page's timer is served: a
  50 Hz clock whose timer came every 11 ms read 45 Hz. The circuit as a whole runs slower instead.
