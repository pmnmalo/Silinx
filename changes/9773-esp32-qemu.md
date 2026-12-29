In short:

- **An ESP32's real firmware in a simulated bench, for the AI assistant's tools:** its flash image runs in Espressif's QEMU,
  installed by the user, on the local server, its serial port on its UART cable.

In detail:

- **An ESP32 in QEMU (#9773):** the Simulation Properties' `qemu` (`system.simulate.qemu`, the MCP's `set_process_properties`
  `simulation: { qemu: { esp: "esp/flash.bin" } }`) names the ESP32s that run their flash image in QEMU: `simulate` starts
  each one and joins its UART0 to the bench as a real board's serial port (`core/bench-real.js`), in real time. A trusted
  project only. The interface cannot choose it yet: a device set so says In QEMU in its Properties, and Simulate Bench there
  warns that it simulates the device's MicroPython instead. Its tests use a small program that
  stands for QEMU; tried by hand with Espressif's QEMU 9.2.2 and MicroPython 1.29, which answers a line typed to it once
  it has booted (typed to during its boot, it crashes there, without Silinx too: the specification says so).
