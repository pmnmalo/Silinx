In short:

- **Verilog: a signed value whose top bit is `z` is extended with `z`** (it was `x`), as the standard has it.

In detail:

- **A signed value's `z` sign (#11136, IEEE 1800-2017 11.8.4):** a signed vector or literal whose top bit is `z` is widened with `z`; with `x`, as before, when it is `x`.
