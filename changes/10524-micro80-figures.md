In detail:

- **micro80-fpga's size and speed on the 7-series and Zynq boards, measured again (#10524):** the figures its tests are held
  to were from before its DAA instruction's correction (#9952). Its 12 builds now take 149 to 154 LUTs and, by nextpnr's
  estimate, every board with a 12 or 100 MHz clock still meets it (102.79 MHz at the least, on the Nexys A7); on the Zybo Z7 it
  reaches 113–114 MHz, not 106–109, still below that board's 125 MHz, as its warnings say.
