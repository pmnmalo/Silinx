In short:

- **Gowin block RAMs timed right:** a 32 or 36-bit single-port block RAM no longer fails Place & Route on hold violations that are
  not real, and a dual-port block RAM's port B address, not checked before, is: a design with a dual-port memory may now
  report a lower clock frequency, or a timing violation that was hidden before.

In detail:

- **nextpnr-himbaechel-gowin's timing of the block RAMs' port B address corrected (Fixes #6847):** the generator of the chip
  databases in YoWASP's 0.11.825 gives the dual-port variants' port B address checks to the SPX9, four times over, and leaves the
  dual-port ones (DP, DPX9, DPB, DPX9B) with none (nextpnr's issue #1803, fixed by 538fd34 after YoWASP's last package).
  `io.nextpnr.gowin` corrects the family's database in memory (`src/fpga/gowin/chipdb-timing.js`) and gives it to nextpnr with
  `--chipdb`; the package's files stay as they are. With another version of the package, or a database
  that does not have exactly this fault, nextpnr runs on the package's own. `gowin-hold.js`, which routed a design with only
  false hold checks again and warned, is gone: there are none left. The package's resources are read a part at a time.
  Tests: gowin-chipdb-timing (every database of the package: only those checks changed; it fails on another version).
