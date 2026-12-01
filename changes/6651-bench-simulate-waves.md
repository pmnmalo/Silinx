In short:

- **Simulate Bench's waves, the whole bench on one time scale:** an FPGA node's every output (its LEDs, its display,
  not only what its cables read) and each UART cable's bytes are in the waves beside the processors' pins and variables.

In detail:

- **The bench's four steps, Simulate everything on one time scale (#6651):** a Simulate run (the page's and the MCP's
  `simulate`) watches its FPGA nodes' every output (core/system-run.js systemFromInputs `record`,
  core/system-sim-compiled.js recordedPins: each bit, the clock left out) and records them as a processor's pins
  (core/system-waves.js recordNodes, recordProcessors before), their linked inputs as their links reach them; each UART
  link's bytes are a wave of 8 bits beside its line (`<link>_byte`: each byte from its start bit to its frame's end, at
  the plan's frame), in the waveform viewer and the VCD. An Emulate run records none, as before.
