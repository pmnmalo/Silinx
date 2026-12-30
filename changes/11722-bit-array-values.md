In short:

- **VHDL to Verilog**: the first values of an array of `std_logic` are kept by ISE for the Spartan-3E too.

In detail:

- **VHDL to Verilog: an array of one-bit elements with a value of its own is one vector (#11722):** `signal m : t := ('0', '1', '1', '0');` was `reg m [0:3];` and an `initial` block, whose values ISE's XST ignores for the Spartan-3E (Xst:2319): the elements were 0. It is `reg [0:3] m = 4'b0110;`, which every tool keeps, for `std_logic`, `bit`, `boolean` and an enumeration of two values, a signal, a variable or a constant. An array that assignments drive is given no value: the `initial` block wrote to its wires, which Icarus Verilog refuses. Test: translate-bit-arrays.
