In short:

- **Spartan-6:** an output with an I/O standard other than LVCMOS25 and a drive other than 12 mA (`IOSTANDARD = LVCMOS33 | DRIVE = 8`) has the
  strength asked for in the bitstream; since 16.0.0 it had another, often a stronger one. Make the bitstream of such a design again.
- **Spartan-6:** an LVCMOS15 or LVCMOS12 output with no drive given, with a LOC on a pin of bank 0 or 2, is now an error that says which drives work, as in ISE.

In detail:

- **A Spartan-6 output's drive by its I/O standard (#10865).** The bitstream writer added the change of the drive to that of the standard, each
  measured alone; ISE has bits of its own for each pair. Since 16.0.0, with a clean DRC and no warning, wrong: outputs of LVCMOS33, LVTTL and
  LVCMOS18 at 2, 4, 6, 8 and 16 mA, and of LVCMOS15 and LVCMOS12 at any drive (at the default 12 mA, the bits of 6 mA). Right: LVCMOS25
  at any drive, LVCMOS33, LVTTL and LVCMOS18 at 12 mA (the default), the slews, the inputs. What the pad did: an LVCMOS33 output of 2 to 8 mA pulled high about as hard as one
  of 12 to 16 mA (faster edges, more current; the logic level the same), one of 16 mA less hard than asked. That is read from the values of the two
  strength fields, which grow with the drive, not from a document of Xilinx's. No example has such an output. The table is ISE's, read in its
  bitstreams (`fpga/s6/pad-drives.js`).
- Measured too, and so in the bitstream: 24 mA (LVCMOS33, LVTTL, LVCMOS25, LVCMOS18), LVCMOS15 at 12 and 16 mA, LVCMOS12 at 12 mA.
- **What ISE has not is refused before the placement**, by the port, the drive and the pad's bank, with what works: ISE's bitgen has less in the top
  and bottom banks (0 and 2): LVCMOS15 up to 8 mA and LVCMOS12 up to 6 mA, so not their default of 12 mA, LVCMOS25 and LVCMOS18 up to 16 mA
  (`y: DRIVE = 12 (the default) at LVCMOS15 in bank 0: 2, 4, 6 or 8 mA only there, as in ISE; 12 mA in bank 1 or 3`). As on the Spartan-3E, a
  warning when the run makes no bitstream; a standard not measured the same way. An output without a LOC is given a pad of bank 1 or 3, as ISE's
  map gives it.
  Tests: s6-pad-drives, s6-iob.
