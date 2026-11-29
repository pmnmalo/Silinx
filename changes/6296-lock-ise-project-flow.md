In short:

- The lock example's project, exported for ISE, builds in ISE's project flow: its controller's alarm output is now named
  `siren`, a name ISE accepts beside the module `alarm`.

In detail:

- **lock in ISE's project flow (#6296):** the exported lock project builds control from its schematic, and ISE's
  schematic-to-HDL step declares a component for each module the schematic instantiates; control's output port `alarm`
  had the name of the module `alarm` (the Petri net's), a redeclaration in VHDL (an entity and its architecture are one
  declarative region, as in #5180), so the project flow stopped before synthesis (`INTEROP status never_run` in the ISE
  nightly). Silinx's own HDL instantiates the entities directly and never met it. The port is now `siren` (same length,
  so lock-circuit's controller block keeps its pins where its wires end), in examples/lock and examples/lock-circuit:
  the schematics, their HDL regenerated from them, top.vhd's and safe's port maps. test/ise/examples.test.js expects no
  warning from ISE on lock (`lock: []`, the Xst warnings gone since #5841). Tests: lock-example (no port, net or instance
  of the examples' schematics named after a module they instantiate; fails on the old sources); the ISE ones on the
  next scheduled run.
