In short:

- **Change… to a bare chip of another package:** the device's pins are chosen among the new package's free I/O pins,
  as New Project chooses them, instead of keeping the old board's pins that the package may not have.

In detail:

- **Change… a device to its own chip of another package picks default pins (#8078):** Change… (the Design pane's, the
  bench's) and the MCP's `change_device`, with no board and a package other than the device's before, now choose the
  constraints' pins as New Project does on a bare chip (#8049), through the same function (`core/chip-bench.js`
  chosenPins, now exported; `core/device-change-apply.js`). Clocks go on a clock pin and the other ports on the package's
  free I/O pins. The constraints are written in the device's format with their I/O standards and clocks kept. The console
  says how many pins were chosen and to change them in I/O Pin Planning, and a port left with no pin is a warning. On
  the same package, or on one whose pins Silinx does not know, the constraints are kept with the warning to check them,
  as before. This holds for a single device project and for a multi-device project's FPGA, from a board or from another
  chip, in English and Portuguese.
