In short:

- **Large Spartan-3E designs:** a design of more than about 110,000 net bits no longer stops at Map with "Maximum call
  stack size exceeded".
- **A design the Spartan-3E has no room for says so:** "18000 LUTs needed, the XC3S1200E has 17344", or "no room for the
  design in the …" with its LUTs, its flip-flops and the device's slices, where only nextpnr's own error was given.

In detail:

- **The lists as long as the design go through loops (#10352):** a call takes about 110,000 arguments, and `lowerRam64` gave
  `Math.max` every net bit of the netlist. The highest net is found with a loop (`highestBit`, `src/fpga/netlist.js`), and so
  are the clock's loads and the path ends of the timing analysis, the ends the LUT resynthesis compares and Yosys's
  repeated warnings. The examples' netlists are unchanged. Tests: `test/nextpnr-large.test.js`.
- **The LUTs counted at Map, and nextpnr's placer out of slices said in the flow's words (#10352):** the check of the block
  RAMs, multipliers and DCMs counts the LUTs too, before nextpnr is started; a design whose LUTs fit and whose slices do
  not (flip-flops of many clocks, enables or resets) is refused with its size and the device's, nextpnr's error below it.
