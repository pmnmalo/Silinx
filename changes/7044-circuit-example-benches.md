In short:

- **The Circuit examples ready to try:** a Circuit project made from an example opens on a bench where the design's module
  is a chip on a breadboard, its inputs on switches, buttons and clocks, its outputs on LEDs and 7-segment displays.

In detail:

- **A Circuit example's bench, its module on a breadboard (#7044):** New Project's Start with Circuit from an example
  (gates-fpga, breadboard-fpga, traffic-circuit, blinky-circuit, stopwatch-circuit, lock-circuit), the browser edition's
  and the MCP's `new_project_from_example` start circuit, make its bench with the top module as a chip of its own (its
  module part, #6839) across a full breadboard: a clock on clk, a slower one on a tick or a step, a push button on a
  reset or a command, a logic switch on each other input bit, a 7447 and a common anode display on a 4-bit BCD output
  (the stopwatch's tenths and seconds), an LED on each other output bit, each part labelled with its port and wired
  with jumpers (`core/circuit-module-bench.js`, the Circuit Wizard's assemblies' builder). Check Circuit says no warning,
  and the bench is tried and simulated as it is; the MCP's text says what is on it.
