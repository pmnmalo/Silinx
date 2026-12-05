In detail:

- **A circuit cannot hold itself through other circuits (#7195, part of #7189):** Check Circuit (the editor's, the MCP's
  check_drawing and simulate_drawing) refuses a chip whose module leads back to the circuit through other circuits, at any
  depth, naming the cycle ("U1 (b): a circuit cannot hold itself: a → b → c → a"; before, only a circuit holding its own
  module was refused): core/circuit-check.js circuitCycle and circuitChipsOf, the project's circuits' chips given by the
  server's projectHdl and the interface's runners. Portuguese. Tests: circuit-recursion.
