In short:

- **A project started as a Circuit is no longer limited:** its toolbar shows Simulate and Try it, which run its
  bench's circuit, and Implement and Program, which are disabled until an FPGA is placed on the bench and say why.
  The menus' flow items are shown the same way, and Toolchain Settings is always there.

In detail:

- **Nothing limited by how a project was started (#8129):** a bench with no device no longer hides the main toolbar's
  Try it, Implement, Program and Toolchain Settings, nor leaves the menus' Implement Top Module, Design Summary, I/O Pin
  Planning, iMPACT and Implemented Design (FPGA View) out. They are shown, those of an FPGA disabled with the reason
  ("Place an FPGA on the bench to implement or program it"). With no module selected, Simulate and Try it open the
  bench and run its circuit (`web/js/circuit-try-bench.js` `runCircuitBench`). The MCP's `try_it bench` on such a
  project steps its circuit by `cycles`, where it refused "has no device to try".
