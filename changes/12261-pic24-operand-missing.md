In short:

- **A PIC24's instruction with an operand missing says so:** `cp w0` gives "an operand is missing" instead of an error of the
  program itself.

In detail:

- **The PIC24's assembler's messages (#12261)**: an instruction with too few operands, in every form, gives "an operand
  is missing" at its line, where many gave "Cannot read properties of undefined"; a register where a branch's, a call's
  or a goto's target is, "a label or an address expected"; one where a branch's condition is, "a condition expected".
  Each has its Portuguese, in the editor, Check Syntax, Build and Try it. What is accepted, and its words, are the same.
