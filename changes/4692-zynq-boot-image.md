In short:

- **A Zynq's C program started from an SD card:** Compile PS Program also makes a `BOOT.bin`: on a microSD card, the board starts
  the program at power-on, with no computer. The programmable logic is not configured yet. Not yet tried on a real board.

In detail:

- **A Zynq's PS program as a boot image (part of #4692):** `BOOT.bin` beside the program's ELF, made by Silinx alone: the boot
  ROM's header (AMD's UG585), the program and a first stage of 34 instructions that does what Run PS Program does over JTAG (the
  clocks, the pins, for a program in the DDR its set-up, its test and the copy), then starts it. A program too large for the
  boot ROM's 192 KB has none, said. The browser edition has Download BOOT.bin, in Portuguese too. The SD card only.
