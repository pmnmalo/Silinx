In detail:

- **The constrained-random engine moved into the package (#8821):** `rand.js`, `rand-expr.js`, `rand-parse.js` and `rand-solve.js`, from `core/`, whose old paths re-export them. The move changes no behaviour; SystemVerilog's `randomize()` will run on the engine.
