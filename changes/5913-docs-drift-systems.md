In detail:

- **docs/SYSTEMS.md as the code has it (#5913, part 2):** the System document's format version 2; the scheduler's
  window a sixteenth of a UART bit or of an SPI's or I²C's clock, 1 µs for a GPIO; the nodes run in the document's order
  in each window; an ESP32 node's SharedArrayBuffer; which engines a System's run puts behind the node contract. Checked
  by test/docs-drift.test.js.
