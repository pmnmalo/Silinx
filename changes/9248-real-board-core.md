In short:

- **A real board in a simulated bench, for the AI assistant's tools:** a device set to real is its connected board, on its
  serial port, talking to the simulated devices over its UART cable.

In detail:

- **Hardware in the loop over UART (#9248):** the Simulation Properties' `real` (`system.simulate.real`, the MCP's
  `set_process_properties` `simulation: { real }`) names the devices that are their real boards: `simulate` opens each
  one's serial port on the local server (`server/serial-monitor.js` `serialChannel`; `ports` gives it) and joins it to the
  bench (`core/bench-real.js`), which runs in real time (`core/bench-realtime.js`). One UART cable a board; its other pins
  are left out with a warning, its other cables refused. Tested with the test rig's simulated Arduino, not on real hardware.
