In short:

- On the 7-series, shift registers of more than 32 stages place and route: nextpnr stopped on "No wire found for port Q31".

In detail:

- **The 7-series' long shift registers (#10354):** nextpnr's xilinx does not connect an SRLC32E's Q31, by which Yosys joins the cells
  of a register with more than 33 stages between its reads, or of more than 32 read at a variable address. The netlist given to
  nextpnr reads stage 31 from a Q at the address 31 instead (xc7-srl.js): the cell's own when it is free, at no cost; else a second
  SRLC32E's, one LUT more for each cascade (1 for 64 bits read at a variable address, 3 for 128), which Place & Route says. The other
  netlists are given byte for byte as before. Test: xc7-srl.
