In short:

- SystemVerilog's `n++`, `n--`, `++n` and `--n` work inside an expression (`a = n++`, `q[i++] = v`), and `++n;` and
  `--n;` work as statements.

In detail:

- **Increment and decrement inside an expression (#8809):** `n++` and `n--` give the variable's value before it
  changes, `++n` and `--n` its value after (IEEE 1800-2017 11.4.2). The variable is assigned at once by the same
  blocking assignment as the statement `n++;`, so it wraps at its width and an x stays x. The standard leaves the order
  open in an expression such as `n++ + n++`: Silinx evaluates from left to right, and each operator assigns when it is
  evaluated (`n++ + n++` with n 1 is 3, and n is then 3). `++n;` and `--n;` are read as statements; they stopped Check
  Syntax before. Synthesis refuses `++` and `--` inside an expression and names them ("SystemVerilog's m++ inside an
  expression cannot be synthesized: write m++; as a statement of its own"), as XST refuses an assignment inside an
  expression; the statement form is synthesized as before. Tests: lang-verilog-sv-incdec.
