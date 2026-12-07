In short:

- The bench's circuits take boards, chips and instruments from their Parts panel: placed on the bench, their devices
  are the System's; a Library circuit as many times as wanted, the project's own once.

In detail:

- **The bench's circuits hold devices (part of #7716):** a circuit at the project's root, in its src/ or in the Library
  may hold boards, chips and instruments (core/mode-parts.js benchPlace; a device's circuit, in its folder, none, its
  words "only the project's bench (bench.circ.json) and its circuits hold…"): its Parts panel offers them, `edit_circuit`
  places them, each named as a device (among the circuit's own in a Library circuit, among the project's devices else)
  and cabled among themselves. A circuit holding devices placed (core/bench-flatten.js subCircuitRefusal): never in a
  device's circuit; one out of the Library once in the project and in no Library circuit (the Parts panel hides it, a
  paste or `edit_circuit` refuses it, saying to move it to the Library); a Library one anywhere. A circuit holding
  devices has its generated HDL's header say them (`-- Devices : uno (Arduino Uno)`, core/circuit-hdl.js), and its module
  with no port (a circuit of devices alone) is a part of its own (core/circuit-modules.js). Tests: mode-parts, bench-flatten,
  module-parts, circuit-chip (unit), mcp-bench-subcircuit, the UI test circuit-subcircuit-devices (new, Portuguese), UI
  circuit-bench-only's words; the user's guide (systems.md).
