In detail:

- **A Zynq's PS GPIO over EMIO, its model and the PL's top (part of #9245):** the simulated PS has GPIO banks 2 and 3
  (`DATA`, `DATA_RO`, the masked writes, `DIRM`, `OEN`, as UG585's register pages), so a program that uses them runs on;
  the generated PL top can bring any of their 64 lines to a pin: an output, an input, or both ways with `EMIOGPIOTN`,
  with a PS–PL register map or without one. Built by the Silinx toolchain in VHDL and in Verilog. The device's setting
  for its lines comes next.
