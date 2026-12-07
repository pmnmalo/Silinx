In short:

- The Silinx toolchain's timing of a -2 7-series part (RealDigital's Urbana) is now the -2's: its frequency estimates
  about 1.17 times what they were, nearer Vivado's.

In detail:

- **The -2 timed as the -2 (#7111):** `@silinx/nextpnr-himbaechel-xc7` 0.7.0 (pmnmalo/nextpnr-spartan#67). Before, nextpnr
  timed every part with its chip database's one speed grade, the -1's (its delays fitted to Vivado's on a -1). Each chip
  database now holds a -2 too: the -1's delays divided by 1.168, Vivado's -2 on the same netlists of the examples being
  1.168 times its -1 on the geometric mean. nextpnr picks it for a -2, -2L or -3 part, along with its placer's and
  router's estimates. On the Urbana's xc7s50csga324-2 the examples' estimates are 1.17 times what they were (blinky
  223.86 MHz, 193.27 before; 186.92 on the Boolean's -1), 0.74–0.89 of Vivado's timing of the same netlist (0.64–0.75
  before; the -1's 0.75–0.93). The recorded comparison's Urbana is held to the usual bounds (`UNDER_OF` without it). The
  -1 parts are unchanged.
