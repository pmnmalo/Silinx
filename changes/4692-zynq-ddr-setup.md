In detail:

- **The Zynq's DDR set-up worked out (part of #4692):** `core/zynq-ps-ddr.js` makes the register writes that bring up the
  DDR3 of the Arty Z7 and the Cora Z7 (512 MB, 16 bits, 525 MHz) from AMD's manual, the memory's datasheet and Digilent's
  board files, with four drive strengths from Xilinx's embeddedsw (MIT). Nothing runs them yet, a PS program still runs in the
  on-chip memory, and they were not tried on a board.
