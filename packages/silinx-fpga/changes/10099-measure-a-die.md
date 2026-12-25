In detail:

- **A further Spartan-3E die's bit database can be measured, stage by stage (#10099):** `measure-die.mjs` writes a die's
  designs, has ISE convert them and builds its layout, LUTs, block RAMs, pads and long-line splitters in a folder of its
  own; the horizontal clock rows' bits are measured (`clock-rows.mjs`) and refused when they are not. The scripts no longer
  assume the four dies; the shipped files are unchanged. Made for the XC3S1600E, which Martijn Vervoort (Quiddle11) proposed.
