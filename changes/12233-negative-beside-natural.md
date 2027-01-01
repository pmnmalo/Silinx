In short:

- **VHDL to Verilog:** a negative integer beside one that is never negative keeps its sign in the Verilog made from a VHDL source, which could
  compute a wrong value with no message. A chip of your own written in VHDL, used in a circuit in Verilog, had the same fault. A source
  with a module that has a width that is not a plain number (a generic, a constant's name) is translated as before: keep it in VHDL.

In detail:

- **An integer that may be negative beside one that never is, in the Verilog made from VHDL (#12233):** with `i` of 0 to 15 and `c` a signed number,
  `i + to_integer(c)` given to more bits than theirs, `i / 3 - (a + j)`, `(i mod 7) + abs c`, a choice between the two, and their comparison `h = m`,
  read the negative one as unsigned: Verilog takes an expression as unsigned when one operand is. The other operand is now signed there,
  `$signed({1'b0, i}) + c`. The quotient of the least number by -1, -32 / -1, keeps its last bit. It reached the read-only translation of a source, and,
  not shown, a part package's module of VHDL in a circuit whose language is Verilog: simulated, synthesized and converted to a schematic. A module
  with a width that is not a plain number keeps its text of before, character by character, and so does the whole source where an expression reads
  such a width (#12243).
