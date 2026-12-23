In detail:

- The processor boards' table is a module of its own, `core/boards-mcu.js`, beside the FPGA boards' files; no change of
  behaviour (part of #5496).
- The names of a Pico's Python firmwares are kept with that table: the page loads the firmware's own module, its files'
  addresses and checksums, on first use, not as it starts (part of #5496).
