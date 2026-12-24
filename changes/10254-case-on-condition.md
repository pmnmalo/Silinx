In short:

- **Verilog translated to VHDL:** a `case` on a condition (`case (&a)`, `case (!en)`, `case (a > 2)`) is translated, as an `if` / `else`.

In detail:

- **Verilog translated to VHDL, a case on a condition (#10254)** with constant items was refused ("a case on a vector of a width not known"). It is
  an `if` / `else` now; with both 1 and 0 given, the second is the `else`, so that no latch is made. `~` of a condition in an expression of more
  than one bit (`case (~(a > 2)) 1: …`, whose `1` has 32) is refused with its own message.
