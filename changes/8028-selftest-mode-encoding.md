In detail:
- **selftest-fpga builds in ISE with no warnings (#8028):** XST made its mode register a state machine of four one-hot
  states, and the count's, left to `when others` by the LEDs' and the display's selects, was read by nothing (Xst:2677,
  "Node <mode_3> of sequential type is unconnected", on every Spartan-3E and Spartan-3A board); `fsm_encoding "user"` did
  not keep XST from it. The register is no state machine to XST now (`attribute fsm_extract of mode : signal is "no"`,
  XST's switch for state machine extraction), its two bits both read. test/examples-xst-registers.test.js checks every
  example's VHDL for such a register.
