In short:

- **An example on a bare Spartan-6 chip wired in full:** lock-fpga made on an XC6SLX4 CPG196 with no board has every
  LED and 7-segment digit wired to the chip, not only its switches and buttons.

In detail:

- **Every Spartan-6 package's pins known (#8120, part of #8057):** an FPGA example made on a bare chip of another
  package gets its pins chosen by Silinx (#8049), but on a package it ships no device description of it knew only the
  pins of that device's boards: the XC6SLX4 CPG196's six, the Cmod S6's, which the inputs took, every output left
  unwired. Every Spartan-6 package's user I/O and global clock pins are now read from Xilinx's package files
  (`scripts/gen-package-io-s6.mjs`, `core/package-io-s6.js`: each package's count the datasheet's, the same pins as
  ISE's device descriptions where Silinx ships one), a clock with no board's oscillator pin placed on the package's
  first global clock's P pin; a package whose known pins run out is said so, how many and whence, no longer as
  constraints placing them on no pin of the chip.
