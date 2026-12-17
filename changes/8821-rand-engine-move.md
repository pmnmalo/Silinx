In detail:

- **The constrained-random engine moved into the HDL package (#8821):** `core/rand*.js` moved to `packages/silinx-hdl/src/`, the old paths re-exporting them, with no change in behaviour. This comes first for SystemVerilog's randomization in test benches.
