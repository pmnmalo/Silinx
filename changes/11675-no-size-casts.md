In short:

- **VHDL to Verilog**: the Verilog of a `.v` has no SystemVerilog size casts, so that every tool reads it.

In detail:

- **VHDL to Verilog: no size cast is written (#11675):** `resize(x - 30, 4)` was `4'(x - 30)`, SystemVerilog's, which Icarus Verilog with `-g2005` and the tools that read a `.v` as Verilog refuse: 15 of the repository's 254 translated VHDL files had one, seven of them examples'. The module has a small function for each width and sign it needs, `function [3:0] low_4(input [31:0] value);`, of a name that the unit has not, and `low_4(x - 30)`; a process's variable or a loop's integer has a part-select, `n[3:0]`. The values are the same. Test: translate-size-casts.
