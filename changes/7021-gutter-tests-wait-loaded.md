In detail:

- **The debugger's UI tests click the breakpoints' gutter once it has loaded (#7021):** since #6882 the gutter's place is
  there from the start, so the tests that waited for `.cm-bp-gutter` measured a line before the gutter's module loaded;
  its loading measured the lines again (at their real height, not the estimate), and the click on line 11 set line 8's
  breakpoint (`processor-debugger` #6609 and #6619 failed on a Mac). `processor-debugger`, `pico-debugger`,
  `processor-sim-break` and `hdl-debugger` wait for the loaded gutter (its dot's spacer). Tests: the four UI test files
  (`processor-debugger` fails on the old code).
