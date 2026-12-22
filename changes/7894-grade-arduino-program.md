In short:

- **Grading an Arduino's program:** an exercise can grade a sketch or an assembly program for an Arduino Uno or Nano: it is
  built, run on its emulator, and its pins and serial port compared with what the exercise expects.

In detail:

- **An exercise of a microcontroller's program (#7894):** `"program": { "board", "baud" }` in place of `top` and `ports`,
  and `run` tests that drive the board's pins (`controls`), send texts to its serial port (`type`) and check its pins and what
  it sent (`expect`), written as a bench's stimulus file with times in ms; `allow.languages` takes `cpp`, `c` and `asm`. The
  compiler's errors and warnings are in the report. In `silinx grade`, the Exercise document (New Exercise on an
  Arduino's project, the tests' lines in its Properties) and the MCP server's `grade`; `exercises/lamp-arduino` is an example.
