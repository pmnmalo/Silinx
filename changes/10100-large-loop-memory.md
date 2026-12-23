In short:

- **Silinx HLS:** a loop of a large count with divisions by a variable no longer runs the compile out of memory, and a loop of more than
  65,536 iterations is no longer refused.

In detail:

- **A function too large for one combinational module (#10100):** the compiler unrolled all its loops before it found that the module does not
  fit the clock and made a state machine: about 1,900 operations an iteration for three 64-bit divisions by a variable, out of memory in a
  loop of 100,000. It stops now at 100,000 operations (a million with the constants) and makes the state machine at once, the same one.
  A loop of more than 65,536 iterations, refused before as "too large for a combinational module", is made a state machine too.
