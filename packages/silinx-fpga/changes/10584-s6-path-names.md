In short:

- Spartan-6: the paths between registers list each register by its signal's name, no longer by its slice's, and every step of the slowest
  paths has its source line.

In detail:

- **The Spartan-6's cells in the timing paths (#10584):** `cellSources` finds a cell by the name the Spartan-6's XDL gives it, its `:` kept,
  and a LUT RAM's parts. A setup's arc says its flip-flop, AFF to D5FF (`sliceArcs6`), so that a path into a carry chain ends in the register
  it reaches, and a second flip-flop is one too; `stageCells` takes the LUT a path enters by, the carry or the wide multiplexers and that
  flip-flop. On eleven examples on the Nexys3 (-3) and the Mimas V2 (-2): 940 of 952 points were named by a slice, now 6 of 532, all of them
  memories (two LUT RAMs and a shift register on each board); 941 of 2496 steps had no source, now none. The periods are
  the same; their least values read the delay in its new place. Tests: timing-paths, timing-bounds-s6.
