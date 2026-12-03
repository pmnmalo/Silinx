In detail:

- **A device's folder, the new files in it (#7013, part of #6906's phase 3):** in a project whose files are in its device's
  folder (`basys2/src/top.vhd`, `basys2/constraints/top.ucf`), New Source, the Clocking, Block Memory, XADC and
  Constraints wizards, the Test Bench Wizard, Import Source and Verify's counterexample test bench put their new files
  in that folder's `src/`, `sim/` and `constraints/`, in the interface and through the MCP's tools; a project of before,
  its files at its root, as before (`core/import-source.js`). The plan that moves a single device's project of before into
  its folder, named by its board (`basys2`, a second copy `basys2_2`), its list, constraints and drawings' links
  following (`core/device-folder.js`): blinky-fpga moved into `basys2/` checks, simulates and builds with no warnings,
  its bitstream byte for byte the one of its files at the root.
