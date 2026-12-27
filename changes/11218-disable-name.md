In short:

- **Verilog**: a `disable` with a name that is not in the design is an error. A design that ran with the warning now stops until the name is corrected.

In detail:

- **Verilog: a `disable` that names no block nor task is an error (#11218)**, with its line, as Icarus Verilog's and Verilator's: it was a warning. In SystemVerilog, a label on a loop, an `if` or a `case` is a name for it.
