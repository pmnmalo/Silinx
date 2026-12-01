In short:

- A System's bench has its SPI clock in its Properties in the Circuit editor.

In detail:

- **A circuit node's SPI clock in the Circuit editor (#6658, step 4 of #6590):** a bench holding a System's boards has
  its SPI parts' clock (#5384: the Pmod AD1's and DA2's SCK; empty, 3.125 MHz) in its Properties (the circuit's own,
  nothing selected), as the System editor's node field had it, with its check (1 Hz to 100 MHz, a refusal said in the
  console) and its Portuguese; the MCP's `edit_circuit` sets it with a `set` of `spiHz` and no id (core/circuit-edit.js
  `setCircuitSpiHz`).
