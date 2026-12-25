In short:

- **Try it runs faster on the processor boards with a circuit**: what has nothing to do, a circuit whose buttons nobody
  presses or a terminal nobody types at, costs almost nothing while the program runs. In the page, blinky on a Raspberry
  Pi Pico goes from half of real time to real time.

In detail:

- **The bench's scheduler lets a device with nothing to do sleep (#10395):** a settled circuit and a silent terminal were
  woken a thousand times per simulated millisecond; now the windows go on, at the same edges, for the other devices alone
  until something changes. Every change, message and time of a run is the same as before.
