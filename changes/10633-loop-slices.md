In short:

- **VHDL slices in a loop:** `v(i downto 0)`, `i` the loop's variable, had the length of the loop's first turn in all of
  them, in the simulation and on the board, with no message. Silinx 16.0.3 has the fault.

In detail:

- **A slice whose length changes with a loop's variable (#10633):** read and assigned, it has each turn's length, where it
  had the first one's.
