In detail:

- **A delay in a Verilog net's declaration, `wire #5 w = a;`, is taken (#11154)**: it was a syntax error. With no value in the declaration (`wire #5 w;`) the error
  says to give the delay to the assignment.
