In short:

- **Try it's LEDs:** an FPGA's LED lit all the time reads 1 in Try it's state (and the MCP's try_it), no longer
  0.9999998 or 1.0000001.

In detail:

- **An LED's share of Try it's window on the compiled engine (#8202):** the cycles an LED was lit, times the clock's
  period, over a window that is not a whole number of cycles, made an LED lit all through it 0.9999998 or 1.0000001.
  Its share is now the cycles it was lit over the cycles run in the window (core/emulate.js boardOutputsFromCounts,
  core/emulate-board-watch.js), so lit all through it is exactly 1. #5612's UI test, waiting for the LEDs to read
  [0, 1, 0, 1, …], timed out on CI. Test: test/emulate.test.js (fails on the old code).
