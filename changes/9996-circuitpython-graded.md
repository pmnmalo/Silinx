In short:

- **CircuitPython graded:** automatic grading takes a Raspberry Pi Pico's or Pico 2's program in CircuitPython.

In detail:

- **Programs in CircuitPython in automatic grading (part of #9996):** an exercise's `program` has a `runtime`,
  `circuitpython`, written by New Exercise and the MCP server's `grade` for a Pico on that firmware and changed in the
  exercise's properties (Python firmware). `code.py` and its folder's files run on the board's own firmware; a submission on
  the other firmware is an Interface Error. The starter project, the Classroom template and a bench of several devices take it too.
- **A device on no board stays not graded (#9996):** the message and the guide say to grade its top module instead.
