In short:

- SystemVerilog test benches can use virtual interfaces: a class drives and watches the design through one.

In detail:

- **SystemVerilog virtual interfaces (#8836, phase 6 of #8664):** `virtual bus_if[.mp] vif` in a module, a class or a function's arguments, given an interface's instance or a modport of it; its signals read, written and waited on (`@(posedge vif.clk)`, `wait`, an `always`), `==` / `!=` with another or `null`; a null one's use an error when the simulation runs; refused by synthesis. The waves show a class handle's and a virtual interface's changes (two handles were taken as equal).
