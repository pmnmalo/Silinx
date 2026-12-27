In detail:

- **An audit of projects with several devices (part of #11283):** `docs/audits/2026-12-27-several-devices.md` compares a device
  alone with the same device beside others, in design, simulation and implementation, and lists what differs, each with its
  issue. The checks on screen are still to be made.
- **A device compared alone and beside others (#11283):** a new test runs the same project twice, once with one device on
  its bench and once with another placed next to it, and expects the same: an FPGA's bitstream, reports and warnings, its
  simulation, the files that renaming, copying and moving modules leave. It also checks that a device placed and taken
  away leaves the project as it was, and that a Library module changed makes every FPGA that uses it out of date, and
  that three identical FPGAs with the same names each keep their own build and simulation.
