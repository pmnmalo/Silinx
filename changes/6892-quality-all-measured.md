In detail:

- **docs/QUALITY.md: every design measured against ISE (#6892):** the 135 builds of 23 designs the run of 2026-11-12
  left unmeasured (itc99-b21 and -b22, the iwls05 designs, light8080, neorv32, t80, secworks-siphash, the spi-fpga,
  uart and verilog-i2c/uart designs, the vtr designs) and the 8 itc99 designs ISE refused then (b04, b07, b11, b13, b14,
  b15, b17, b20, fixed since by #3820 and #6629), measured 2026-12-02/03 at Area, Speed and Fast: 67 designs built by
  both flows at each goal, the page no longer partial. Slices −12% at Area, −19% at Speed and Fast; critical path −7%,
  −1% and +10%. vtr-mkPktMerge's and light8080's ISE sizes look wrong (#7008).
