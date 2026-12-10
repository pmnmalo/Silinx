In short:

- **An older multi-device project with one board on its bench opens as one:** its System (a terminal, a circuit) is moved
  onto its bench again, as before.

In detail:

- **A multi-device project of before whose bench holds one device migrated (Fixes #8043):** with no profile kept (#7925
  A3), a project of format 5 whose bench held one FPGA, its terminal in its System document only, was read as a single
  FPGA's: its document never moved onto its bench, its files moved into the FPGA's folder (Emulate Bench, Simulate Bench
  and the Parts panel waited for it). Its description's profile `system` tells it while its System document is there
  (`core/project-open.js` layoutSteps). Tests: project-open (a regression test, failing on the old code); the UI tests
  system-emu-circuit, system-pic24, system-pico.
