In short:

- Circuits: the Part editor makes a part's state machine or module of VHDL or Verilog, imports its drawing, and tries
  the part alone.

In detail:

- **The Part editor's state machine, module, drawing and Try it, phase 4c (#6544, #6394):** its behaviour also a state
  machine (`web/js/part-editor-logic.js`: delay, clock, reset, its level and kind, encoding, initial state; its states and
  their outputs `Q=1`; its transitions, from, to, condition, outputs) or a module of HDL (language, module, source),
  each to start from made of the pins (`core/part-edit-logic.js`: a clock and a reset found by their names; a module's
  ports the inputs and outputs, its outputs 0); its deeper check once the draft passes the reader (`partProblem`:
  compiled, its ports, run within its budget), said in the console. ⋮ ▸ Import Drawing… (an SVG of at most 16 KB, its
  text the draft's, rebuilt by `core/skin-svg.js` before it is shown, as an image) and Remove Drawing. Try it: the part
  run alone (`core/part-package.js` partStepper), a click on an input pin its level, the outputs' levels shown; an edit
  ends it. Portuguese labels; docs: circuits. Tests: part-edit-logic (a toggle built by the edits and run, modules in
  both languages, the drawing), part-edit, UI part-editor (the state machine built, its deeper check, tried; a module
  tried; \$system refused; a drawing imported, a hostile one refused; Portuguese).
