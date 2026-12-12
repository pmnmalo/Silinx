In short:
- A bare ECP5 chip on the bench is drawn with its package's own balls: a CSFBGA285's A17 and B18, a CABGA381's Y2 (the ULX3S's), a CABGA554's and CABGA756's every I/O ball.

In detail:
- The ECP5's BGA packages drawn with their own balls, their grid, their rows' letters and their places with no ball, read from Lattice's public pinout files (`scripts/gen-package-balls-pinouts.mjs`, each file checked by its SHA-256): before, some were drawn by their ball count, without 17 to 51 of their I/O balls (#8153).
- The packages' places with no ball written short in the generated modules, a row's columns together and its runs as ranges, the packages with the same balls listed once (the 7-series' and Zynq's too, drawn as before): start-up stays within its budget (#8153).
