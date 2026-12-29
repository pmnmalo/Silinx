In short:

- **A flip-flop or a counter with its clock open** makes VHDL that compiles: it keeps its first value, with the warning there was.

In detail:

- **An open clock (#10822)**: the clock of a flip-flop or a CNT left open was written as the literal 0, `rising_edge('0')`, which VHDL
  refuses. It is a signal at 0, in VHDL and in Verilog.
