In short:

- **The Pano Logic G1, a board by Martijn Vervoort (Quiddle11):** its pins for New Project and I/O Pin Planning, and its
  bitstreams built by the Silinx toolchain, for its chip, the Spartan-3E XC3S1600E. Not tried on a real board yet; the bench
  shows the chip alone, and the examples have ports the board has no pin for.

In detail:

- **The Pano Logic G1 (#10099):** `panologic-g1` (`core/boards.js`), Quiddle11's entry, its three LEDs one resource as the
  other boards' are. No drawing of it on the bench yet (#10667); its clock pin, U10, and its 10 ns are not confirmed.
- **The XC3S1600E in the Silinx toolchain (#10099):** in its FG320 package, in the local server and the browser edition. The 12
  examples, placed and routed by Silinx for it with the Nexys2-1200's pins, then given to ISE, pass its DRC with no warning, and its
  bitstreams are Silinx's, the headers apart.
- **I/O Pin Planning on a board with no drawing (#10099):** its Board view is disabled, its tip saying why, in place of an empty view.
