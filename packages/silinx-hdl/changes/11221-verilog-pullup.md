In detail:

- **Verilog's `pullup` and `pulldown` (#11221):** read (`parser-items.js` `pullInst`), elaborated as a process with a weak constant (`pull` on it), refused by `toVerilog`.
- `tri0` / `tri1` nets: a strong driver overrides a weak one.
- A `supply` strength wins over a strong driver (`supply` of the signal); a pull on a variable is an error. A `specify` block with path delays that are not 0 is on its module (`pathDelay`), and the simulation's log says that they are not simulated.
