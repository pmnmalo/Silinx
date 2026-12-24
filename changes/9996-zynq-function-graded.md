In short:

- **A Zynq's function in the PL graded:** automatic grading runs a program's function moved into the programmable logic.

In detail:

- **A function moved into the PL in automatic grading (#9996):** a submission whose Zynq's program has a function in the PL (Move
  Function to the PL) is graded, where it was an Interface Error: the function runs as the hardware Silinx HLS makes of its source.
  A source missing or refused is a Compile Error at its line, and a test that fails while the program waits for its function says
  so. New Exercise, Expected from the Reference and the MCP server's `grade` take such a project too.
- **The guide says a Zynq's grading's other limits (#9996):** its starter project has no register map nor EMIO lines, the
  processors' own buttons cannot be pressed, and interrupts are not simulated.
