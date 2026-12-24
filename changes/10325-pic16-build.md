In short:

- **C for the PIC16, built in Silinx:** the PICDEM 2 Plus's and the PICDEM 4's C is compiled by Silinx's own compiler, in the
  browser too, with nothing to install. Build, Try it, Simulate and the grading use it. A `.hex` made with Microchip's XC8 still
  runs as before.
- **Eight examples in C** for the two boards, from a knight rider to a combination lock.

In detail:

- **Build (#10325):** every `.c` file of the board's folder, its errors and warnings in the console by file and line, the
  program words and the RAM used; Build All, the browser edition, the local server and the MCP server alike. Not taken, each an
  error on its line: `float`, `printf`, recursion, pointers to functions, assembly.
- **A `.hex` made elsewhere (#10325)** and named as the board's Firmware is not written over by Try it, Simulate or Build All, even
  with C beside it, nor by the board's own Build, which makes its own in the folder's `build/` and makes that one the Firmware.
- **The starter (#10325)** of a new PICDEM project builds and runs at once.
- **Grading (#10325):** an exercise's `program.board` can be `picdem2plus` or `picdem4`, in C, graded by its pins.
- **The examples (#10325):** `blinky`, `traffic`, `stopwatch`, `clock` and `lock` with the suffix `-picdem2plus`; `blinky`, `traffic`
  and `lock` with `-picdem4`, whose LCD is not simulated.
