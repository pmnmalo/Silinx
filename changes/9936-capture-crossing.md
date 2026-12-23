In short:

- The logic analyzer no longer takes, rarely, the samples of the capture before for the new one's, just after arming again.

In detail:

- **The capture core's flags cross to the JTAG clock in order (#9936):** arming again changed the acknowledge and cleared the
  done flag on one clock edge, each crossing on its own: with the done flag's route the slower, the PC could read the new
  acknowledge with the old done, and the old samples as new. The acknowledge is now read two JTAG clocks after the flags
  (core/ila.js), and an arm sent before the last one is acknowledged changes nothing (two within a clock of the capture read
  as none). The PC's side and the status word are as they were; a design has the new core once implemented again. That order holds
  while the flags' routes differ by less than two JTAG clocks. The console no longer names the analyzer's clock and JTAG's as not
  timed against each other: timing.txt does. Tests:
  ila-crossing (simulated in VHDL and Verilog, each flag's route the slower; its synchronizers' stages flip-flops, none a
  LUT's shift register, on the 7-series, the Spartan-3E and the Spartan-6; not tried on a board).
