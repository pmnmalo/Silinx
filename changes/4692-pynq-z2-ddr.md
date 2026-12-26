In short:

- **The PYNQ-Z2's C program in its DDR:** its Properties offer the board's 512 MB of DDR as the program's memory, as the Arty Z7's
  and the Cora Z7's do. Not yet tried on a real board.

In detail:

- **The PYNQ-Z2's DDR described (part of #4692):** 16 bits at 525 MHz, with the board's own delays, by TUL's board file in
  Xilinx's board store. The PYNQ-Z1's is still refused: its manual names another memory, whose datasheet was not read.
- **The Zynq boards' notes corrected (part of #4692):** those of the Zybo Z7, the Arty Z7, the Cora Z7 and the two PYNQ boards say that
  a program starts from an SD card too, and the Arty Z7's and the Cora Z7's that it can run in the DDR.
- **The guide's list of what a Zynq board lacks (part of #4692):** no longer names the programmable logic's interrupts, which exist.
