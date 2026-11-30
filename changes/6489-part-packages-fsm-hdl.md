In short:

- Circuits: a part package's behaviour may be a state machine or a module of VHDL or Verilog, run in Try it and in the
  circuit's HDL, checked and bounded before it is used.

In detail:

- **Part packages, phase 2 (#6489, #6394):** `core/part-check-logic.js` reads a state machine (`"kind": "fsm"`: its clock
  and reset pins, at most 64 states and 512 transitions, conditions of at most 200 characters) and a module of HDL
  (`"kind": "hdl"`: VHDL or Verilog, at most 32 KB; its text refused, with the line, for a system task but $signed,
  $unsigned, $clog2 and $bits, a directive but `timescale, VHDL's file, textio and std.env, a library but ieee).
  `core/part-logic.js` makes either the chip's core, as the library's ICs written in VHDL (core/circuit-hdl-core.js, a
  package's own Verilog kept): a state machine written by Silinx's FSM generator, a module translated into the other
  language (core/translate.js); before it is used (the project's parts read, Import Part, new_part, your library), its
  module is compiled, its ports matched to the pins (one bit each), and run through every combination of its inputs
  within its budget (`core/circuit-live-model.js` liveModel's optional budget, PACKAGE_BUDGET: 50 ms and 100 000
  events a step; past it, the part stops, its outputs X), the trial in 2 s; refused with its reason otherwise. Clocked
  lines noted for the circuit's lint (data-as-clock: the pins read as the chip reads them). Docs: circuits; SECURITY.md.
  The Parts panel's tip, Part info and the circuit's HDL header say how such a part behaves (by its state machine, by
  its module of HDL), in Portuguese too. Tests: part-logic (a toggle's state machine and a 2-bit counter in Verilog and in VHDL, in Try it's engine and the
  circuit's HDL in both languages, no warnings; the hostile modules; the grammar's refusals), mcp-parts, part-check, UI circuit-part-packages.
