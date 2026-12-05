In detail:

- **An Arduino sketch's failed build no longer makes the local server exit 1 (#7383):** @silinx/avr-gcc's driver keeps
  `process.exitCode` as it was around each tool's run (Emscripten's runtime set it to a tool's non-zero exit), as
  @silinx/msp430-gcc's does (#7372). Test: avr-compile-server (fails on the old code).
