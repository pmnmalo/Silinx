In short:

- **A state diagram on the bench is an ideal chip:** Try it runs it by the diagram's own engine, as its Simulate panel
  steps it, not by its generated HDL; its clock and reset are pins wired on the bench like any other.

In detail:

- **A state diagram's chip run by its own engine (#7194, part of #7189):** a state diagram's module placed on a bench (or
  a circuit) runs in Try it, Simulate Bench and the MCP's `simulate_drawing` by `core/fsm.js`'s engine
  (`core/circuit-live-model.js` fsmChipModel, withDrawingModels: the server's projectHdl and the interface's runners),
  with its HDL's behaviour: its reset state at first, its next state on its clock pin's rising edge, a synchronous or an
  asynchronous reset at its level, its Moore and Mealy outputs, a don't care or an unknown input's effect X. Nothing
  drives its clock or reset implicitly (the maintainer, #7189). One with generics runs by its HDL. Tests:
  circuit-fsm-chip (every state diagram of the repository against its HDL run live, in VHDL and Verilog, step by step;
  a Mealy output, a don't care, a synchronous and an asynchronous reset active low; the server's runners).
