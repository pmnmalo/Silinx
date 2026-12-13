In short:

- **The DE0-CV's KEY4 (RESET_N) on the bench:** drawn as a key you can press in Try it, as the other keys; an active-low key held on the bench reads as pressed.

In detail:

- **The DE0-CV's KEY4 a button of its places (#8364):** its art drew it but its places had no button for RESET_N, so the
  bench had nothing to press; it is a place now, drawn and pressed there as KEY3..KEY0. The OrangeCrab's `rst_n`, which the
  audit (#8362) listed with it, is an output (the design pulls the header's RST low to reload its bootloader), not a button:
  `test/board-drawn-parts.test.js` no longer asks for one.
- **An active-low button pressed on the bench reads as pressed (#8364):** the bench's Try it inverted an active-low
  button's level before the run inverted it again, so a DE0-CV key held on the bench read as let go
  (`web/js/circuit-try-bench.js`); the run alone applies it now.
