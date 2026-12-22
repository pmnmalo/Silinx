In short:

- **View C Model:** what is computed on an x or a z is refused, with its line, instead of read as a number; an output not
  driven (`en ? d : 1'bz`) is given as 0, a comment of the C saying so.

In detail:

- **The C model's x and z (#9703):** a comparison, an operation, a condition, an index or a shift amount on an x or a z has
  no meaning in C: refused, with its line. A z is given as 0, as the model's header says of every unknown bit (it was 1).
- **The C model's products and shifts (#9703):** those of 8 and 16-bit values are made in 64 bits: `g * g` of 16 bits
  overflowed the `int` C promotes them to. Tests: `test/hdl-c.test.js`, the C compiled with the undefined-behaviour
  sanitizer and compared with the simulator.
