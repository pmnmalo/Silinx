In short:

- **VHDL: a `signed` beside a string literal:** `c = "1000"`, `c < "1000"` and `c + "111"` read the literal as a `signed`.

In detail:

- **The sign of VHDL's literals, slices and concatenations (#9952):** a string literal, or a concatenation of literals and
  bits alone, beside a `signed` is a `signed`, as numeric_std has it (it was unsigned); a slice whose bounds are not
  constant keeps its vector's sign, and a concatenation with a `signed` part is `signed`. A concatenation's sign is kept by
  the simulator and by `toVerilog`.
