In short:

- **Check Syntax and the synthesis**: two blocks that assign the same bit are an error, "Multi-source", also when the bit is chosen by a `casez`, a `casex` or a range of a `case` in a loop, or by a loop that changes its own variable. In a design with an `inout` they built wrong hardware with no error, and a `casez` in any design.

In detail:

- **The turns of more loops are followed (#11344):** the check of the nets driven twice follows the choices of a `casez` and of a `casex`, a range and VHDL's `case?` on a loop's variable, and a loop that changes its variable in its body by values known at the synthesis. Bits apart are no error. Where the circuit decides the variable's value nothing is said, as before.
- **The netlist's check looks at each net (#11344):** a net that the netlist drives twice, and that no tri-state can drive, stops the synthesis in a design with an `inout` or a `Z` too: "the net '<n>' of the netlist is driven twice, by no tri-state: the netlist is not the design's". One tri-state anywhere, or the `?` of a `casez`, turned the check off for the whole design. It also stops the designs that the first check cannot follow: a loop of more than 500,000 statements, and latches at a variable's index beside another block's bits.
