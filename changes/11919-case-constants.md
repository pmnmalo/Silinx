In detail:

- **A Verilog `case` of an expression with an operation on constants (#11919)**, `case ((2'd2 + 2'd3) | s)` with plain numbers: the operation is
  its value at the choices' width, 5, which `holds` (`synth-latch.js`) took to fit the expression's own 2 bits. The circuit took a branch
  where the language has none. An unsigned `&` with one operand that fits is known to fit now.
