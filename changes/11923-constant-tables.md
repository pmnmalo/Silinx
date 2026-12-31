In short:

- **A VHDL simulation with a large constant table starts at once**, however many places read it.

In detail:

- **VHDL simulation: a constant table read at many places (#11923)** was made plain numbers again for each of them before the first run: 0.8 s for 65,536 bytes read at 1,000 places, now 7 ms. Its numbers are made
  once, for all the processes that read it.
