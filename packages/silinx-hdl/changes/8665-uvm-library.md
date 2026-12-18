In detail:

- **A library's headers and include folder (#8665):** `compile`'s sources may be headers (`header`: included, never
  compiled alone) and name the folder their `` `include ``s are read from first (`incdir`), before a project file of
  that path or base name: Accellera's UVM library, whose base names repeat, compiled under `uvm/`.
