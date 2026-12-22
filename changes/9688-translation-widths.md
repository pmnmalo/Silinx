In short:

- **VHDL shown in Verilog:** the translation of a VHDL source keeps each expression's own width and sign: `a + b > 100`,
  `a + 1 = 0`, `signed(a * b)` or a signed `resize(a + b, 9)` give the VHDL's values.

In detail:

- **A VHDL source translated to Verilog, each expression at its VHDL width and sign (#9688):** Verilog reads an operand at
  its context's width, an integer at 32 bits, and one unsigned operand makes the whole expression unsigned; a cast
  (`8'(a + 1) == 0`, `$signed({1'b0, i})`) is written where the value would change, and only there. `mod` of a value that
  may be negative takes the divisor's sign, a signed `resize` to fewer bits keeps the sign, an integer of a few bits is
  computed at 32. The parts' logic written in VHDL has its Verilog from the same translation. Tests:
  `test/translate-widths.test.js` (values worked out by hand, random expressions against numeric_std's rules, Yosys).
- **The translator's VHDL writer loaded with the first translation opened (#9688, #5093):** the page starts with the
  Verilog one only, a circuit's chips' (`core/translate-source.js`): 3,640 → 3,604 KiB, the budget kept as it was.
