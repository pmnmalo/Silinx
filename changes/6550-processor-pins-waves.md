In short:

- **A processor's pins in the waves:** Simulate shows each pin of an Arduino, a PIC24, a Pico or an ESP32 once, as it is
  on the board, also the pins nothing is linked to (an Arduino alone shows its LED's D13); a stimulus that holds a pin
  shows it in its wave.

In detail:

- **Simulate a processor, 2a: its pins in the waves (#6550, #6549, #6541's phase 2):** a Simulate run (Simulate Node,
  Simulate System, the MCP's simulate and its VCD) records every pin of its processor nodes (core/system-waves.js
  recordProcessors, the scheduler's record): each pin once, its level on the board (what the node drives; an input, or
  one it only pulls up, what reaches it: a link, or a header pin or a button held from outside, the scheduler's hold),
  no longer twice (as it drove its link and as its link reached it); its unlinked pins too, those that were ever 0 or 1.
  An Emulate run records none (it has no end). The stimulus file's controls hold a processor's free header pin, its
  level in its wave. Docs: Systems.
