In detail:

- **selftest-fpga's one ISE warning expected (#8431):** XST makes selftest's mode register a state machine of four one-hot
  states and trims the fourth, the count's, left to `when others` by the LEDs' and the display's selects
  (`WARNING:Xst:2677 - Node <mode_3> of sequential type is unconnected in block <selftest>.`, on every Spartan-3E and
  Spartan-3A board and in the Basys2's ISE project flow; the Spartan-6's XST does not). Neither `fsm_encoding "user"`
  (#8028) nor `fsm_extract "no"` (#8326) kept XST from it, so the ISE tests now expect that warning
  (`SELFTEST_S3_ISE_WARNINGS`, test/examples-lib.mjs) and the source carries neither attribute; the open flows'
  netlist is unchanged. CLAUDE.md, ONBOARDING.md and the docs name it with micro80-fpga's.
- **Tests follow the Tang Nano 9K's switches on its own parts (#8431):** test/mcp-nextpnr-reports.test.js's expected
  placement warnings for blinky-fpga on the Tang Nano 9K (`swon[1]`'s sinks) are nextpnr's since #8479 moved the board's
  switches; test/quickfix.test.js's selftest line 101.
