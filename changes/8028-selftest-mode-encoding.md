In detail:
- **selftest-fpga builds in ISE with no warnings (part of #8028):** its mode register keeps its own two-bit encoding
  (`attribute fsm_encoding of mode : signal is "user"`, as lock's and blinky's state registers): XST made it a state
  machine of four one-hot states, and the count's, left to `when others` by the LEDs' and the display's selects, was read
  by nothing (Xst:2677, "Node <mode_3> of sequential type is unconnected", on every Spartan-3E and Spartan-3A board).
  test/examples-xst-registers.test.js checks every example's VHDL for such a register.
