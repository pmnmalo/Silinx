In short:

- **Triggers on the bench, for the AI assistant's tools:** a Simulate run stops at a pin's edge, a UART byte, an SPI
  transfer or an I²C address or byte, as at a breakpoint, and goes on as the run with no stop.

In detail:

- **Triggers of a Simulate run (#5497):** conditions on the bench's signals kept in the Simulation Properties
  (`system.simulate.triggers`) and set by the MCP's `set_process_properties` (`simulation: { triggers }`): `simulate` stops
  at the first match, says what it saw and when, and goes on to the next with `debug: ['continue']`. They are read at each
  window's end of the scheduler (`core/bench-trigger.js`), which does not narrow its windows for them, so the run is the
  same; a run with none reads nothing. One on a signal the run does not have is left out, with a warning. The SPI and I²C
  decoders (`core/bench-decode.js`) read their lines as they grow. Tested on the `uart-avr`, `spi-avr` and `i2c-avr`
  examples against the runs with no trigger.
