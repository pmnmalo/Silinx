In detail:

- **An FPGA board's interfaces on its pins (#6477, the bench-only design's phase 2):** a bench-only project's FPGA board
  part names its interfaces' signals by its board's pins (a UART's tx on JA2); the System's check, its runs and its build
  find each signal's port through the node's constraints file (core/system-constraints.js `interfacePorts`, the port
  on that pin's package pin), a pin no port is on a warning. `edit_circuit`'s `set` sets an FPGA part's interfaces, each
  checked as Add Interface checks it; its Properties show them. uart-avr's UART on JA2 and JA3 checks and runs as on its
  module's ports.
