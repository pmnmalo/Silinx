In short:

- **Spartan-6:** a design with a shift register (a delay line) of 64 bits or more builds with the Silinx toolchain; Implement stopped
  with "Timing analysis failed due to combinational loops".

In detail:

- **A shift register of 64 bits or more on the Spartan-6 (#11082).** Two SRLC32Es in a chain share a slice, the first one's last stage
  leaving by DMUX and entering the next one by DX. nextpnr's timing took DMUX as DX's bypass, a combinational loop, and stopped; it is
  now the clock's, as in Silinx's timing report, and an SRLC32E's data on the bypass is timed before the clock.
  Test: s6-srl-cascade (64, 96 and 128 bits, and 32 beside other logic, on the four boards, in Verilog and in VHDL, the routed design simulated as its netlist).
