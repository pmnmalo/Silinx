In short:

- Spartan-3E: an output at LVCMOS18 (or another I/O standard or drive the Silinx toolchain has no bitstream of) is said before
  Place & Route, by its port, with the ones there are.

In detail:

- **The Spartan-3E's I/O standards and drives checked before the placement (#9718):** an output at LVCMOS18, LVCMOS15 or LVCMOS12, a drive
  of 16 mA at LVCMOS25, a PCI, SSTL or HSTL pin was refused by Generate Programming File only, by its pad. Place & Route refuses it at its
  start when the run makes the bitstream, and gives a warning when it does not.
