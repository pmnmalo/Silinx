In short:

- **The Circuit examples ready to try:** a Circuit project made from an example opens on a breadboard to play with, its
  switches, buttons and clocks the inputs, its LEDs and 7-segment displays the outputs. Four are circuits of 74xx chips
  alone (gates-circuit, breadboard-circuit, blinky-circuit, stopwatch-circuit); traffic-circuit and lock-circuit put
  their design's module on the breadboard as a chip.

In detail:

- **The Circuit examples redone (#7044):** New Project's Start with Circuit offers gates-circuit, breadboard-circuit,
  traffic-circuit, blinky-circuit, stopwatch-circuit and lock-circuit; gates-fpga and breadboard-fpga are FPGA examples
  only. gates-circuit (the prime detector in NAND gates: a 7404, two 7410, a 7420), breadboard-circuit (breadboard-fpga's
  74161 and 74194 circuit), blinky-circuit (a knight rider: a 74161, a 7486, a 74138 and eight LEDs) and
  stopwatch-circuit (a 7408, two 7490, two 7447, two displays; a switch run, a button clear) are their bench alone, no
  other source (`scripts/circuit-example-benches.mjs` makes them; its check that the files are its own).
- **A Circuit example's module on its bench (#7044):** a Circuit project made from traffic-circuit or lock-circuit (New
  Project, the browser edition and the MCP's `new_project_from_example` start circuit, its text saying what is on it)
  has its top module as a chip of its own (its module part, #6839) across a full breadboard: a clock on clk, a slower
  one on a tick or a step, a push button on a reset or a command, a logic switch on each other input bit, a 7447 and a
  common anode display on a 4-bit BCD output, an LED on each other output bit (two rows), each labelled with its port
  and wired with jumpers (`core/circuit-module-bench.js`, the Circuit Wizard's assemblies' builder). Every Circuit
  example's bench is checked with no warning and simulated as it is.
