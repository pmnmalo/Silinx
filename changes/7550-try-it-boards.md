In short:

- Try it on a bench that holds boards says in the console that it runs the circuit's own parts, and that the boards and
  their designs run in Emulate Bench.

In detail:

- **Try it on a bench with boards (#7550):** a multi-device project's bench (uart-fpga-pico: a Pico and a Basys2) ran
  in Try it with nothing to show, `t = 0 ns`, and no word of why. As it starts, the console now says `Try it runs the
  circuit's own parts; its boards (pico, fpga) and their designs run in Emulate Bench (the Emulate task: Bench ▸ Emulate
  Bench)`, once per start (core/circuit-parts.js boardsNote, web/js/circuit-try.js); simulate_drawing of such a bench
  says the same on its second line. Tests: mcp-simulate-drawing, the UI test circuit-try-boards (new), in Portuguese.
