In short:

- SystemVerilog covergroups take arguments and can be declared in a class.

In detail:

- **SystemVerilog functional coverage, the end of its third part (#8829, phase 5 of #8664):**
  - A covergroup's arguments, given by `new(…)`, are read by its coverpoints and bins: each object's bins are made with its values, and the Coverage report merges the objects' bins by name.
  - A covergroup declared in a class covers the class's properties: made by `cg = new` in its methods, sampled by `cg.sample(…)`.
  - Refused for now: `ref` arguments and a class's covergroup sampled at an event.
