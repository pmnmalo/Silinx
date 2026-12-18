In short:

- SystemVerilog interfaces can hold clocking blocks, used through a modport (`p.cb.x`) or a virtual interface (`v.cb.x`, `@(v.cb)`).

In detail:

- **SystemVerilog clocking blocks in an interface (#8836 part 3, phase 6 of #8664):** an interface's clocking blocks, one per instance (`bus.cb.x`); a modport that lists one (`modport tb (clocking cb)`); a module of that modport uses it through its port (`p.cb.x`), a virtual interface through the instance it holds (`v.cb.x`, `@(v.cb)`); a clocking block's signal given a name (`input now = a`). A virtual interface's initializer is checked as an assignment is (`virtual bus_if.m2 v = bus.tb`).
