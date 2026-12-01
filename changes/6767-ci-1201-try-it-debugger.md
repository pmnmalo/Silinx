In short:

- **The System's waves open again:** Simulate Bench's and Simulate Node's waves no longer fail to open (the HDL
  debugger's buttons are left out of a recorded run's window).
- **Try it in the Simulate task:** each node of a System's (or a Board project's) Simulate tree has its Try it, as its
  row in the Design pane.

In detail:

- **The System's waves and the HDL debugger (#6767, #6770):** the waveform window of a recorded run (the System's
  waves, web/js/system-waves-view.js) mounted the HDL debugger (#6650), which read the processes of a design it does
  not have: Simulate Bench's and Simulate Node's waves threw. The debugger is mounted only for a run with a design
  (web/js/isim-run.js), and packages/silinx-hdl's `simDebugger` takes a run with none. Test: sim-debug (a recorded run:
  no stops, its breakpoints said; it threw before).
- **Try it, the scheduled CI of 2026-12-01 (#6767, #6768, #6769, #6770):** a node's Try it (#6651) reachable from the
  Simulate task's tree too, before its Simulate Node (web/js/system-simulate-ui.js), as every row's process must be
  (#6423); the title of a board part's Try it in its Properties in Portuguese. The UI tests that listed the rows'
  processes, the Simulate tree and the code editors' toolbars (#6577's Try it) before Try it updated: system-program,
  system-firmware, system-firmware-pic24, design-system-nodes, processor-shield, system-implement,
  system-simulate-tree, circuit-node-ifaces, editor-asm-check, cpu-c-editor, editor-py-check.
- **No Try it for an Arduino's .S (#6769):** a GNU assembler's preprocessed file, avr-gcc's, which Silinx's
  assemblers do not read: the code editor's Try it button left out (web/js/try-routine-button.js).
- **ngspice's RC oscillator (#6768):** its capacitor's lowest voltage is ngspice's first time step's, not time 0's
  (eecircuit-engine gives no point at time 0 under UIC): a few microseconds, 0.014 V, when the 74LS14's output is high
  from time 0. The analog run is the same; the UI test circuit-ngspice takes below 0.1 V.
- **One copy (#1406, #6772, #6778, #6779):** the Part editor's modules (core/part-edit.js, part-edit-bits.js,
  part-edit-logic.js) use core/util.js's `clone`. **No prototype (#3560, #6771, #6777):** the HDL debugger's table of
  a stop's reasons.
