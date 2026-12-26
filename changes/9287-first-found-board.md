In short:

- **Two boards of the same kind:** when the programming tool cannot choose a board by its serial number (the MSP430
  LaunchPads' tools, some FPGA boards'), Silinx now refuses to program while several are connected. Before, both
  programs went to the first board found.

In detail:

- **A programmer that cannot pick a board, with several connected (#9287):** Program All, Program Device and the MCP's
  `program_board` refuse the device (`firstFoundRefusal`, `core/bench-program.js`) and ask for no board. This covers
  mspdebug and MSP430Flasher, and an FPGA programmer for which `toolBoard()` gives nothing: xc3sprog, iMPACT,
  openFPGALoader with a cable that is not FTDI's. mspdebug's `-s` is not read by its `tilib` driver, and its `-d` takes a
  serial port that does not say which of the eZ-FET's two it is, so neither selects a LaunchPad. With one board connected
  nothing changes.
