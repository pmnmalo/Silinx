In short:

- **A Zynq board with a PS program can change its HDL language**, in its Properties and by the MCP.

In detail:

- **An FPGA device's HDL language changed whatever C is in its folder (#9670):** the change was refused, naming the PS's
  program (`ps/main.c`) or a Silinx HLS source, as if they had to be in the new language. The PS's program is no HDL, and
  Silinx HLS makes a C source in VHDL or in Verilog. A microcontroller's change is still refused when its sources cannot run in it.
