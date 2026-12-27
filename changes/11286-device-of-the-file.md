In short:

- **Several devices on the bench:** the Clocking, Block Memory and XADC wizards, Silinx HLS and the Test Bench Wizard work
  for the device whose folder the file is in, no longer for a Spartan-3E or for another device's module of the same name.

In detail:

- **The device a tool works for, on a bench of several (#11286, #11292):** the Clocking, Block Memory and XADC wizards (and
  New Source's offer of the last) and Silinx HLS (its report, its HDL, its co-simulation, its state machine) read the project's device, which a bench of several devices does not have: a
  Spartan-3E at 50 MHz, with no message. They take the device whose folder the file goes to, or is in (`core/bench-devices.js`,
  `pathProject`). A Library module's is its FPGAs' while they are one device; else it is refused, naming them. The MCP's
  wizards, given no `location`, take the bench's one FPGA, and ask which of several. One device alone is as before.
- **A module of one name in two devices (#11287):** the Test Bench Wizard takes the module of the device whose
  folder the test bench goes to, not the last one's, and asks whose when it goes to neither's; with no location,
  it goes to its module's device's `sim/`.
