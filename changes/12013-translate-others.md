In short:

- **VHDL translated to Verilog**: `('1', b, others => '0')` keeps its first elements: the translation gave them the value of `others`.

In detail:

- **VHDL translated to Verilog: an aggregate with elements by their place and then `others` (#12013):** `z <= ('1', b, others => '0');` was `assign z = 8'h00;`, the elements before `others` lost, with no message, since the translation has taken `others` beside other elements. It is now `{1'b1, b, 6'b000000}`, the elements from the left in a falling range and in a rising one, as GHDL has the VHDL; more elements than the vector has are refused. The simulation and the synthesis of the VHDL itself were right.
