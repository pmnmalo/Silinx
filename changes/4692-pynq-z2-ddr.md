In short:

- **The PYNQ-Z2's C program in its DDR:** its Properties offer the board's 512 MB of DDR as the program's memory, as the Arty Z7's
  and the Cora Z7's do. Not yet tried on a real board.

In detail:

- **The PYNQ-Z2's DDR described (part of #4692):** 16 bits at 525 MHz, with the board's own delays, by TUL's board file in
  Xilinx's board store. The PYNQ-Z1's is still refused: its manual names another memory, whose datasheet was not read.
