In short:

- **Synthesis**: a Verilog `for` loop whose variable is a small `reg` is built, where Yosys failed.

In detail:

- **Synthesis: a loop on a `reg` of a few bits (#11314):** `reg [2:0] i;` with `for (i = 0; i < 4; i = i + 1)` stopped the build ("Non-constant function call in constant expression"): the loop's start, condition and step are written with their operators, no longer as tables of their values.
