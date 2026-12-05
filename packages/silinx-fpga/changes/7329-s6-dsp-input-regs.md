In detail:

- **A Spartan-6 DSP48A1's registered inputs timed by their own register (#7329):** `hardArcs6` (`fpga/s6/timing-arcs.js`)
  gives an A, B, C or D input whose own register is used (A0REG/A1REG, B0REG/B1REG, CREG, DREG) that register's setup
  (trce's `Tdspdck_B_B0REG`, 0.172 ns at -2), not the multiplier register's (`Tdspdck_B_MREG`, 3.1 ns at -3). Before, the
  stopwatch example routed by ISE on the Mimas V2 was timed at 9.23 ns, against trce's 5.93; it is now 5.89 ns. The
  arcs are the same at -3, on the Nexys3 and the Atlys.
