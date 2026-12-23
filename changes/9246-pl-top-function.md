In detail:

- **A function of a Zynq's PS program in the PL's top (#9246, step 2, its first part):** the generated top holds the module
  Silinx HLS makes of the function, its registers on M_AXI_GP0 in a 4 KB window of their own, alone or beside the PS–PL
  register map's, in VHDL and in Verilog; built by the Silinx toolchain with no warning. A function that uses an enum's type
  stays in the PS, said: its size is not the same on both sides. Nothing in the interface uses it yet.
