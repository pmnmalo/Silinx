In short:

- **The Lattice Certus-NX Versa Evaluation Board:** the Certus-NX's first board, built by the Silinx toolchain, drawn as the
  real board on the bench, its LEDs, digit, switches and buttons tried there; a + VGA board for VGA.

In detail:

- **The Certus-NX Versa (#9212, phase 2):** its description (its LFD2NX-40-8BG256C, its 25 MHz on F16, its eight LEDs, its
  seven-segment digit as `hex0`, its DIP switch, its four buttons and its USB's UART, each pin at its bank's standard,
  LVCMOS33, LVCMOS18 or LVCMOS15H); the examples' LEDs, display and switches SW4..SW7 on its Pmods; its drawing after Lattice's
  user guide FPGA-EB-02032, its part in the circuit editor's library (J8_1…J6_12), under Show inside too. Every example builds
  on it with no warning, its 25 MHz met (`test/examples-nexus.test.js`), and through the MCP (`test/mcp-nexus.test.js`).
- **A board's own digit beside a display on its header (#9212):** a `hexN` digit's place among the board's digits is its
  resource's `digit0` on, so that the Versa's own digit does not light with the header display's first.
- **Check Constraints on the high-performance banks (#9212):** a pin given LVCMOS33 in a bank at LVCMOS15H or LVCMOS18H is an
  error, as in any other bank: the `H` standards' voltages were not read.
