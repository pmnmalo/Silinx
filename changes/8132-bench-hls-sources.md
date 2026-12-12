In short:

- **The bench takes C/C++ (HLS), register maps and memory files:** in a project started as a Circuit, and on any
  project's bench, Add Source now offers a C or C++ function (Silinx HLS), a register map and a memory file, simulated
  there as an FPGA's are.

In detail:

- **The bench place's sources (#8132, the maintainer's decision on #8129):** a project with no device and any
  project's bench take Silinx HLS's C and C++ (and their headers), register maps and memory files (`.mem`, `.hex`),
  where #7427 left them to a device (`core/source-types.js`). Constraints and IP (clock manager, block memory, XADC, a
  Zynq's PS program) stay a device's. The MCP's `c_simulation`, `c_cosimulation`, `c_synthesis_report` and
  `c_generated` are no longer refused on a bench with no device (`server/mcp-design-only.js`).
