In detail:

- **A truth table's chip run by its own engine (#7194, part of #7189):** a truth table's or a Boolean algebra's module placed
  on a bench runs by the expression its results show and its HDL is made of (`core/circuit-live-model.js` tableChipModel:
  core/logic.js outputForm, its don't cares resolved as there, every form), an input's unknown bit X only where it changes
  an output. Tests: circuit-table-chip (every table of the repository on every row, random tables with don't cares in
  every form, against their HDL run live in VHDL and Verilog; unknown inputs; the server's runners).
