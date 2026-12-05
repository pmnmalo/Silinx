In short:

- **A module's chip takes its parameters:** a counter's `N=8` on the bench has its eight bits, set in its Properties.

In detail:

- **A module's instance's parameters (#7194, part of #7189):** a module part's `generics` (its module's generics or
  parameters, integers) give it a definition of its own, its module elaborated with them (`core/circuit-live-model.js`
  instanceDefs through `core/circuit-parts.js` partDefOf and setInstanceDefs: its pins its ports' bits then); kept by the
  circuit's normal form, set in its Properties and by `edit_circuit`'s `set` (`generics`, refused when not integers, empty
  its default), run live with them, written as a generic map (VHDL) or `#(…)` (Verilog) in the circuit's HDL. Tests:
  instance-params (unit, the MCP), UI instance-params.
