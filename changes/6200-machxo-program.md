In short:

- **The MachXO2's and MachXO3's boards programmed from Silinx (#6200):** *Configure Target Device* loads the .bit into the
  FPGA's SRAM on the STEP-MXO2 V1.1 (through its STEP-FT232H module) and the MachXO3LF Starter Kit (its FT2232H), by
  openFPGALoader on the local server or over WebUSB in the browser edition; a .bit for another part refused. Checked on
  simulated boards only.

In detail:

- **MachXO2 / MachXO3 programming (#6200):** the local server's openFPGALoader (`-b machXO3SK -m`, `-b step-mxo2_v1.1 -m`), the
  .bit read as an ECP5's (ecppack's Lattice format) and its part and IDCODE checked against the project's (`MACHXO_IDCODES`,
  Project Trellis's database); in the browser, the same FTDI chips' MPSSE (`programMachxoSram`; the STEP-FT232H a cable of its
  own, `ft232`, 0403:6014) and Lattice's sysCONFIG, now shared with the ULX3S's ECP5 (`core/lattice-sram.js` `loadLatticeSram`,
  moved as it was out of `core/ft231x-jtag.js`). The open families' bitstreams a table (`OPEN_BITSTREAMS`: Lattice's .bit or the
  Gowin's .fs, and their IDCODEs) instead of conditions on their names: core/open-bitstream.js, core/usb-program.js and
  server/programmer.js test no family by its name now (the ratchet lowered). The programming page names a programmer that is
  not on the board ("through its programmer (STEP-FT232H)"), in Portuguese too. MCP: `program_board` on both boards. Tests:
  programmer, usb-program (the simulated FT2232H and FT232H with a MachXO), open-bitstream, mcp-board, tool-descriptors,
  family-profile, family-conditions; UI program-open (both interfaces, Portuguese), machxo2-device, standalone-program.
