In short:

- A Zynq board with a C program and EMIO lines, beside another device on the bench, needs no HDL module: it is checked, simulated,
  tried and built as it is.

In detail:

- **A Zynq device with no module of its own (part of #9657):** with a PS program and EMIO lines, its PL is the top Silinx writes,
  `<device>_zynq`, with the PS7, the lines and its PL function, if any, in VHDL and in Verilog; its constraints are its lines'.
