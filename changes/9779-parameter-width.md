In detail:

- **Verilog translated to VHDL, a vector and a parameter (#9779):** `h * P`, `h / (P + 1)`, `h | P` or `h * (5 << 5)` were
  computed at `h`'s width, with a wrong result and no message; the vector is resized first, as with a plain number.
