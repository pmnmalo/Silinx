In detail:

- **A variable that several `always` blocks share by name alone (#11183):** one `integer i` for the loops of a module: each block has a variable of its own in the Verilog for the synthesis, where every block that uses it gives it a value first (`ownVariables` in `bound-walk.js`).
