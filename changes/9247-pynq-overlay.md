In short:

- **PYNQ:** a Zynq board's design with a register map can be used from Python: Write PYNQ Overlay writes its bitstream, its
  description, a Python driver and a starter notebook for the board's Jupyter. Tried with
  PYNQ 2.7's and 3.0.1's own Python on a computer; not on a real board yet.

In detail:

- **Write PYNQ Overlay (#9247):** a process of a Zynq device (the MCP's `run_process` `pynq`; in the browser edition, a zip to
  download): the up-to-date bitstream, the least `.hwh` PYNQ's `Overlay` reads, a driver with `read_<register>()` and
  `write_<register>(value)` for each register of the PS–PL register map, and a notebook. FCLK0 never starts faster than the
  design was built for. Refused with no AXI4-Lite register map, or with a bitstream missing, out of date or another device's.
  A map's interrupt is not described to PYNQ, and the run says so.
