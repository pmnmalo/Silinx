In short:

- SystemVerilog test benches can use clocking blocks: `cb.x <= v`, `cb.y`, `@(cb)` and `##n`.

In detail:

- **SystemVerilog clocking blocks (#8836 part 2, phase 6 of #8664):** `[default] clocking cb @(posedge clk); … endclocking` in a module or a program; its inputs sampled just before the event (`#1step`), its outputs driven at the event plus their skew (`cb.x <= v`), `@(cb)`, `##n` of the default clocking block, inout signals; refused by synthesis. A clocking block in an interface is not supported yet.
