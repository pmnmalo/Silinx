In short:

- A Raspberry Pi Pico's or Pico W's program in C can be put on the board: **Program** downloads its `.uf2`, which you copy to
  the board's RPI-RP2 drive.

In detail:

- **The `.uf2` of a Pico's C program (#9231):** Program Device and Program All build the firmware if needed, check its `.hex`
  (the flash, boot2 and its CRC) and make its `.uf2`, on the local server and in the browser edition alike. The page
  downloads it and the console says how to copy it to the board; the local server also writes it beside the `.hex`. The
  MCP's `program_board` does the same and names the file in `data.given`. Silinx does not write the drive itself yet.
- The `.uf2` has no page missing inside a 4 KB flash sector, as the Pico SDK's elf2uf2 writes it: the RP2040's bootrom may
  lose part of a sector that is not written whole.
