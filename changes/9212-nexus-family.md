In short:

- **The Lattice Nexus, a family of the Silinx toolchain:** the CrossLink-NX (LIFCL-17, LIFCL-40) and the Certus-NX
  (LFD2NX-40), built to their `.bit` by nextpnr-nexus and Project Oxide's prjoxide (downloaded on first use, 7 MB), their
  pins written as a PDC; the examples on Lattice's CrossLink-NX Evaluation Board, drawn as the real board.

In detail:

- **The CrossLink-NX and the Certus-NX (#9212, phase 1):** two families of the Silinx toolchain, their parts and packages
  from the data sheets (FPGA-DS-02049, FPGA-DS-02078), their flow Yosys's `synth_lattice`, nextpnr-nexus (by router1:
  router2 fails the board's 12 MHz pad's arc to its clock buffer) and prjoxide pack, YoWASP's `@yowasp/nextpnr-nexus`
  0.11.825 downloaded on first use (the local server's and the browser's), its timing report and utilization in the
  reports. Their constraints are a PDC (Lattice Radiant's `ldc_set_location`, `ldc_set_port -iobuf`, `create_clock`): I/O
  Pin Planning, Check Constraints and the editor's check read and write it (nextpnr-nexus's I/O types, DRIVE, SLEWRATE,
  PULLMODE). No simulation models, no power step, the board not programmed from Silinx yet.
- **The CrossLink-NX Evaluation Board (#9212):** its description (its LIFCL-40-9BG400C, its 12 MHz on L13, its 14 LEDs, DIP
  switch and three buttons, active low, first for a top with the level generics; the examples' LEDs, switches and buttons on
  its Raspberry Pi header, their display and UART on its Pmods; a + VGA board, its VGA on PMOD0 and PMOD1); its drawing, as
  faithful to the real one as Lattice's user guide shows it (its black PCB, every part where it is, its silkscreen's names),
  in the Board Emulator, on the bench and under Show inside; its part in the circuit editor's library (JP5_1…JP5_40,
  J17_1…J19_12). Every example builds on it with no warning, its 12 MHz met (`test/examples-nexus.test.js`), and through
  the MCP (`test/mcp-nexus.test.js`).
- **The Nexus's package pins (#9212):** every CrossLink-NX and Certus-NX package's user I/O from Project Oxide's database
  (`scripts/gen-package-io-oxide.mjs`, `core/package-io-nexus.js`: its pads with a PIO, the configuration's last, its primary
  clocks' pins), so that an example on a bare chip gets a free pin for each port; the LIFCL-40 BG400 and the LFD2NX-40
  BG196 among the bare chips of `test/examples-bare-chips.test.js`.
