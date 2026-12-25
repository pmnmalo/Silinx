In short:

- **The compiled simulation:** a bit repeated 32 times, or a one-bit `signed` extended to 32 bits, compared wrong
  (`{32{s}} == 32'hffffffff` was 0). The simulator and the board were right. Silinx 16.0.3 has the fault.

In detail:

- **A bit repeated 32 times in the compiled engine (#10627)** is 4294967295 when it is 1, where it was JavaScript's -1.
