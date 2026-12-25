In short:

- Spartan-3E: the minimum period of a design whose slowest path leaves a carry chain may change by about 1 %, closer to ISE's delays.

In detail:

- **The carry out of a slice (#10388):** on the Spartan-3E's SLICEL, its delays to XB and YB are ISE's, no longer the SLICEM's: the one from the
  chain to YB was 0.077 ns short, the others long. Of the examples, three change on one board each: blinky, vga (shorter) and lock (longer).
