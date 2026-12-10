In short:

- **More SystemVerilog:** `unique`, `unique0` and `priority` `if` and `case`, `inside`, `case … inside` and `foreach`
  are read, simulated and synthesized; the simulation warns of a `unique` or `priority` statement's violations.

In detail:

- **SystemVerilog's unique / priority, inside and foreach (#8034, its first phase):** Check Syntax, the simulation and
  the Silinx toolchain's synthesis read them (packages/silinx-hdl). A violation of a qualified if or case is a warning
  at the end of its time step (*unique case violation: no case item matches*), none for a glitch; synthesis makes a
  `unique` case full and parallel, a `unique0` one parallel, a `priority` one full. Tests:
  test/lang-verilog-sv-statements.test.js (the values and warnings, the netlist simulated, Yosys's own reading of
  unique and priority, the design proved equivalent to its Verilog-2001 version); the guide (simulating.md) and
  docs/IR.md.
