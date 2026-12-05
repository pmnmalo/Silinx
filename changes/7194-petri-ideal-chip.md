In detail:

- **A Petri net's chip run by its own engine (#7194, part of #7189):** a Petri net's module placed on a bench runs by its
  clock step (`core/petri.js`, `core/circuit-live-model.js` petriChipModel: its marking from its initial one, its enabled
  transitions whose guard is true firing in priority order on its clock pin's rising edge, its synchronous reset, its
  marked places' outputs and its fired transitions' registered pulses). Tests: circuit-petri-chip (the lock's alarm and a
  net with a capacity, a weight, an inhibitor, guards, a pulse and a reset active low, against their controller's HDL run
  live, VHDL and Verilog; the server's runners).
