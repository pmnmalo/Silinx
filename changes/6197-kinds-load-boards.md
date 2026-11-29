In detail:

- **The System's engines loaded and its emulated boards made by node kind (#6197, part of the architecture audit
  #5902):** each kind of core/system-kinds.js has its `load` (avr8js for an Arduino; rp2040js and its firmware for a
  Pico; an ESP32's MicroPython, made before the run; a Zynq PS's Worker), and `loadEngines` (core/system-run.js) calls
  them in the kinds' order instead of a chain of conditions on the nodes' kinds and architectures; the System
  Emulator's boards (`emulationBoards`, core/system-emu.js) are one function per kind, dispatched by the node's kind. No
  behaviour change; `psNodeId` moved to core/system-kinds.js, core/system-build.js exports it as before. Tests:
  system-kinds (each kind's load with its nodes, in order; a node of no kind skipped); kind-conditions' counts lowered
  (system-run.js: 2 conditions on an architecture and 3 on a kind fewer; system-emu.js: 4 and 3 fewer).
