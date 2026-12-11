In short:

- In the System Emulator, an FPGA board's rotary encoder, its power switch and its serial terminal's typed line now work
  as in the Board Emulator, and so do the modules on its headers.

In detail:

- **An FPGA board's inputs in the System Emulator (#8051, phase 3c):** the rotary encoder's turns and the line typed to
  the serial port's RX are levels the worker sets in the run's time, each board's queued (`core/system-host.js`
  `sequence`, `core/system-emu-fpga-io.js`); the power switch turns the board dark, and on again starts its design
  from now (`power`, the compiled node's `restart`). The modules on a board's headers are drawn and driven as the
  Board Emulator's. The MCP's `try_it` (and a stimulus file's) `controls` take an FPGA board's `rot`, `rx` and `power`.
  The XADC, Watch and the oscilloscope follow in phase 3d.
