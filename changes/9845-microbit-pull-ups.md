In short:

- **The micro:bit's examples with only the board:** no switch reads on any more: SW2 and SW3 are on P13 and P14, and LD6 and
  LD7 on P19 and P20, the pins the board pulls up.

In detail:

- **The micro:bit's P19 and P20 (#9845):** with nothing wired the emulator reads them 1, whatever pull the program asks
  for, as the board's 4.7 kΩ pull-ups make them; before, 0. The six examples' shield has LD6 and LD7 there, and SW2 and
  SW3 on P13 and P14, and their benches are drawn again, no wire over a part it is not wired to (#10006). A project made
  before keeps its own program and wiring and runs as it did with its shield; with only the board its SW2 and SW3 now
  read on, as they do on a real one. Tests: system-sim-nrf52, processor-examples-microbit, bare-processor-boards,
  mcp-microbit.
