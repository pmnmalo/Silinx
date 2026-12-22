In short:

- **An Arduino runs C or C++:** its Base language can no longer be MicroPython, which it does not run. A bench that has it
  already opens as it is, and Check Bench and Build say to choose C or C++ in its Properties.

In detail:

- **An Arduino's languages are C and C++ (#9619):** an Uno's or a Nano's MicroPython is refused as another board's
  language is, by its Properties and by the MCP's `edit_circuit`. On a bench that has it already, nothing is changed:
  Check Bench gives an error, and the build plan says it is not buildable, where it said it was programmed over a REPL
  the board has not.
