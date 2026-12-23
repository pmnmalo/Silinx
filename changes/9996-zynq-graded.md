In short:

- **A Zynq's program graded with its logic:** automatic grading runs a Zynq board's C program and its programmable logic together.

In detail:

- **A Zynq whose processors run in automatic grading (part of #9996):** a bench's exercise takes a Zynq board with its PS
  program, its register map and its EMIO lines, alone on the bench or with other devices. Its tests read the board's LEDs, the
  processors' own LED and what the program prints on a terminal. New Exercise, the MCP server's `grade`, Expected from the
  Reference and the starter project take it too. A function moved into the PL is not graded yet.
- **A run test past its time limit says how far it got (#9996):** a program's or a bench's, how many milliseconds of its run had
  been simulated by then.
