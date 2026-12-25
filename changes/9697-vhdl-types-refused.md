In short:

- **VHDL with the wrong types is refused now:** Silinx simulated and built some VHDL that no other tool takes: `if v then`
  of a vector, `v + 1` of a `std_logic_vector`, `a and b or c` with no brackets, `to_integer(v)` of a `std_logic_vector`,
  `unsigned("0101")`, `unsigned(('0', '1'))`. Each is an error now, at its line, with how to correct it. **A project with such code, which
  simulated before, no longer simulates nor builds until it is corrected.**

In detail:

- **The types of VHDL's expressions, in every check (#9697):** Check Syntax, the check as one types, a simulation's start,
  the builds (a bench's devices' too), the labs, the grader, `silinx check` and `silinx sim`, and the MCP's `check_syntax`,
  `simulate` and `run_process` refuse them, each file in its own standard: `if a then` of a `std_logic` is an error in
  VHDL-93 and legal in VHDL-2008. `and` and `or` mixed and the conversion of a string literal are errors, as in ISE's XST,
  and so is the conversion of an aggregate, `unsigned(('0', '1', '0', '1'))`, which is written `unsigned'(…)`. An index of what is no array (`e(0)` of a `std_logic`) is an error too.
  The messages and their help are in English and Portuguese.
- **The MCP's `run_process` checks the design first (#9697):** it runs Check Syntax before an FPGA's build, as the
  interface's Synthesize and Implement do, and builds nothing when it has errors.
- **`silinx check` and `silinx sim` give the design checks' errors too (#9697):** a signal driven twice, a missing
  library, the types; they printed the compiler's and the elaboration's only.
