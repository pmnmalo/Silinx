In short:

- **A module's `inout` connected to one bit or a slice of a bus** (`pad u (a, en, q, y[0]);`), or an IOBUF on a bit of one, is synthesized by the Silinx toolchain:
  it stopped with "expression 'resx' not supported by synthesis".

In detail:

- **An `inout` on a part of a bus in the synthesis (#10874):** the simulation's two copies of it (#4360) are one connection in the synthesis's input, in VHDL and in
  Verilog, in a generate loop and at any depth.
