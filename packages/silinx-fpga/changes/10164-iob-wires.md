In detail:

- **The wires to the registers in the IOBs (#10164):** a wire into O2 is counted 0.137 ns longer, one into SR, REV, ICE, OCE or TCE 0.173
  (`SPEED_4.pad.wireO2` and `wireCtl`, timing.js), both checked on three routed designs in no fit. A design with no register in an IOB
  keeps its figures. Test: s3e-ioregs-trce.
