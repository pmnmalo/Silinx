In short:

- **Conversions to drawings:** a condition on a vector (`(k & 4'b0100) != 0`, `~k == 4'b0011`) keeps its meaning in every
  Boolean notation when an HDL module, an ASM chart or a Petri net is made a state diagram.

In detail:

- **A condition written in a notation (#9438):** `&`, `|` and `~` on more than a bit are written as themselves; they came out
  as the logical AND, OR and NOT (in Verilog's notation, `&&`, `||` and `!` as the bitwise ones). On signals of one bit the
  notation's signs as before.
- **An AND in an XOR (#9441)** is written in parentheses, `(a.b) ⊕ c`: without them it read back as `a.(b ⊕ c)`.
- **The VHDL of a state diagram or an ASM chart (#9439):** `~4'd1` and `4'd9 + 4'd9` are worked out at the width of what they
  are combined or compared with, as in the Verilog and in Try it.
- **A VHDL module made a drawing (#9440):** a comparison in an `xor`, `((not c) = "000") xor (a = '1')`, keeps its literal's
  width.
