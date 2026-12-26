In detail:

- **VHDL translated to Verilog: `resize` of a signed sum, difference or shift to more bits (#11197)** drops the carry that VHDL drops: `resize(c + d, 9)` is `9'($signed(c + d))`, not `9'(c + d)`, which every Verilog tool computes with 9 bits.
- **VHDL translated to Verilog: `not (not a)` is `~(~a)` (#11198)**, and `abs (not a)` has `-(~a)`; `~~a` and `-~a` are not valid Verilog, and other tools refuse them.
