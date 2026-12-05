In detail:

- **An MSP430 program's failed build no longer makes the local server exit 1 (#7372):** @silinx/msp430-gcc's driver
  keeps `process.exitCode` as it was around each tool's run (Emscripten's runtime set it to a tool's non-zero exit).
  Test: msp430-gcc-fetch (fails on the old code).
