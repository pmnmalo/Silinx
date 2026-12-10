In detail:

- **The PIC24 reactive test's node program is its own (#7981, #5552):** `test/reactive-pic24.test.js` made its project
  from uart-fpga-pic24, whose pic node's program is C since #7898 (`lcd_uart.c`, `explorer.c`), so XC16 linked that
  program with the test's `main.c`: `main` and the configuration words twice (the ISE runner's nightly). The example's C
  is now deleted first (`withoutProgram`, `test/xc16-example-build.mjs`), and a test without XC16 checks the node's
  program is the unit and the test's `main.c`, one `main()`, each configuration word once.
